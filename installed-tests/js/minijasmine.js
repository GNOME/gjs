#!/usr/bin/env -S gjs -m
// SPDX-License-Identifier: MIT OR LGPL-2.0-or-later
// SPDX-FileCopyrightText: 2016 Philip Chimento <philip.chimento@gmail.com>

import GLib from 'gi://GLib';

function _filterStack(stack) {
    if (!stack)
        return 'No stack';

    return stack.split('\n')
        .filter(stackLine => stackLine.indexOf('resource:///org/gjs/jsunit') === -1)
        .join('\n');
}

// Install things onto the global object that Jasmine checks for or requires.
globalThis.module = {exports: true};  // will be overwritten with Jasmine exports
// This makes Jasmine select the Node implementation of ClearStack.
globalThis.process = {versions: {node: 'gjs'}};
// Needed for the browser implementation of GlobalErrors, which does nothing
// since these functions are no-ops.
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
// Jasmine's ClearStack requires the presence of queueMicrotask() or MessageChannel.
globalThis.queueMicrotask = function queueMicrotask(fn) {
    Promise.resolve()
        .then(fn)
        .catch(err => setTimeout(() => {
            throw err;
        }));
};
// Jasmine requires an environment with structuredClone(). This is a bad but
// sufficient polyfill. It throws on any special cases that JSON.parse and
// JSON.stringify won't handle
globalThis.structuredClone = function structuredClone(any) {
    if (any === undefined || (typeof any === 'number' && !Number.isFinite(any)))
        throw new Error(`add special case for ${any} in minijasmine's structuredClone`);
    for (const type of ['bigint', 'function', 'symbol']) {
        if (typeof any === type)
            throw new Error(`add special case for ${type} in minijasmine's structuredClone`);
    }
    for (const ctor of [ArrayBuffer, DataView, Date, Error, Map, RegExp, Set, Object.getPrototypeOf(Int8Array)]) {
        if (any instanceof ctor)
            throw new Error(`add special case for ${ctor.name} in minijasmine's structuredClone`);
    }
    // Also omits properties with value undefined, and converts undefined array
    // elements to null, but that's probably harmless. and difficult to test for
    return JSON.parse(JSON.stringify(any));
};

void imports.jasmine;
const {installGlobals, jasmine} = globalThis.module.exports;
export let environment = jasmine.getEnv();
environment.configure({
    random: false,
});
installGlobals();
delete globalThis.module;
delete globalThis.process;
delete globalThis.queueMicrotask;

// This is the one place in Jasmine tests where the main loop is OK to use
// eslint-disable-next-line no-restricted-properties
const mainloop = GLib.MainLoop.new(null, false);

// Reporter that outputs according to the Test Anything Protocol
// See http://testanything.org/tap-specification.html
class TapReporter {
    #specCount = 0;
    #errorsOutput = [];
    #formatter = new Intl.DurationFormat({style: 'digital'});

    // Print additional diagnostic info on failure
    #printFailedExpectation(testName, expectation) {
        const output = [];
        const messageLines = expectation.message.split('\n');
        output.push(`Message: ${messageLines.shift()}`);
        output.push(...messageLines.map(str => `  ${str}`));
        output.push('Stack:');
        let stackTrace = _filterStack(expectation.stack).trim();
        output.push(...stackTrace.split('\n').map(str => `  ${str}`));
        print(output.map(l => `# ${l}`).join('\n'));

        if (this.#errorsOutput.length)
            this.#errorsOutput.push('―'.repeat(GLib.getenv('COLUMNS') || 80));
        this.#errorsOutput.push(`Test: ${testName}`);
        this.#errorsOutput.push(...output);
    }

    #printDebugLog(logEntry) {
        const elapsed = Temporal.Duration.from({milliseconds: logEntry.timestamp});
        print(`# ${this.#formatter.format(elapsed)}: ${logEntry.message}`);
    }

    jasmineStarted(info) {
        print(`1..${info.totalSpecsDefined}`);
    }

    jasmineDone(result) {
        result.failedExpectations.forEach(expectation => {
            print('not ok - An error was thrown outside a test');
            this.#printFailedExpectation('Global', expectation);
        });
        result.deprecationWarnings.forEach(warning =>
            this.#printFailedExpectation('Global', warning));

        // On exit, print any errors which occurred for meson test -v
        if (this.#errorsOutput.length)
            printerr(this.#errorsOutput.join('\n'));

        if (result.overallStatus === 'incomplete')
            print(`Bail out! Incomplete: ${result.incompleteReason}`);

        stopMainLoop();
    }

    suiteDone(result) {
        result.failedExpectations.forEach(expectation => {
            print('not ok - An error was thrown outside a test');
            this.#printFailedExpectation(`Suite ${result.fullName}`, expectation);
        });
        result.deprecationWarnings.forEach(warning =>
            this.#printFailedExpectation(`Suite ${result.fullName}`, warning));

        if (result.status === 'pending')
            print('# Suite was excluded:', result.fullName);
    }

    specStarted() {
        this.#specCount++;
    }

    specDone(result) {
        let tapReport = result.status === 'failed' ? 'not ok' : 'ok';
        tapReport += ` ${this.#specCount} ${result.fullName}`;
        if (result.status === 'pending')
            tapReport += ` # SKIP ${result.pendingReason}`;
        else if (result.status === 'notApplicable')
            tapReport += ` # SKIP ${result.notApplicableReason}`;
        else if (result.status === 'disabled' || result.status === 'excluded')
            tapReport += ` # SKIP ${result.status}`;
        print(tapReport);

        if (result.status === 'failed') {
            result.failedExpectations.forEach(expectation =>
                this.#printFailedExpectation(result.fullName, expectation));

            if (result.debugLogs) {
                print(`# Logs for ${result.fullName}:`);
                result.debugLogs.forEach(log => this.#printDebugLog(log));
            }
        }
        result.deprecationWarnings.forEach(warning =>
            this.#printFailedExpectation(result.fullName, warning));
    }
}

environment.addReporter(new TapReporter());

// If we're running the tests in certain JS_GC_ZEAL modes or Valgrind, then some
// will time out if the CI machine is under a certain load. In that case
// disable Jasmine timeouts and just let the Meson timeout take effect.
const gcZeal = GLib.getenv('JS_GC_ZEAL');
const valgrind = GLib.getenv('VALGRIND');
if (valgrind || gcZeal)
    jasmine.DEFAULT_TIMEOUT_INTERVAL = 2 ** 31 - 1;

export function stopMainLoop() {
    GLib.idle_add_once(GLib.PRIORITY_HIGH, () => mainloop.quit());
}

/**
 * The Promise (or null) that minijasmine-executor locks on
 * to avoid exiting prematurely
 */
let mainloopLock = null;

// A test can acquire and quit the main loop. This happens when testing the main
// loop itself, in testAsyncMainloop.js. Return true in that case, as we don't
// want to exit minijasmine. Return false only if minijasmine itself is finished.
export async function runUntilShouldExit() {
    await mainloop.runAsync();

    // If runAsync resolved but a test has the lock, continue. If there is no
    // lock, it means Jasmine finished.
    const lock = mainloopLock;
    mainloopLock = null;
    if (!lock)
        return false;
    await lock;
    return true;
}

/**
 * Stops the main loop but prevents the minijasmine-executor from
 * exiting. This is used for testing the main loop itself.
 *
 * @returns a callback which returns control of the main loop to
 *   minijasmine-executor
 */
export async function acquireMainloop() {
    // Wait for any previous test's sub-main-loop to finish
    if (!mainloop.is_running()) {
        await new Promise(resolve =>
            GLib.idle_add_once(GLib.PRIORITY_DEFAULT, resolve));
    }

    let resolve;
    mainloopLock = new Promise(_resolve => (resolve = _resolve));
    mainloop.quit();

    return () => resolve();
}
