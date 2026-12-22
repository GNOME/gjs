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

let jasmineRequire = imports.jasmine.getJasmineRequireObj();
let jasmineCore = jasmineRequire.core(jasmineRequire);

export let environment = jasmineCore.getEnv();
environment.configure({
    random: false,
});
// This is the one place in Jasmine tests where the main loop is OK to use
// eslint-disable-next-line no-restricted-properties
const mainloop = GLib.MainLoop.new(null, false);
export let retval = 0;
export let errorsOutput = [];

// Install Jasmine API on the global object
let jasmineInterface = jasmineRequire.interface(jasmineCore, environment);
Object.assign(globalThis, jasmineInterface);
delete globalThis.process;
delete globalThis.addEventListener;
delete globalThis.queueMicrotask;

// Reporter that outputs according to the Test Anything Protocol
// See http://testanything.org/tap-specification.html
class TapReporter {
    constructor() {
        this._failedSuites = [];
        this._specCount = 0;
    }

    jasmineStarted(info) {
        print(`1..${info.totalSpecsDefined}`);
    }

    jasmineDone() {
        this._failedSuites.forEach(failure => {
            failure.failedExpectations.forEach(result => {
                print('not ok - An error was thrown outside a test');
                print(`# ${result.message}`);
            });
        });

        stopMainLoop();
    }

    suiteDone(result) {
        if (result.failedExpectations && result.failedExpectations.length > 0) {
            globalThis._jasmineRetval = 1;
            this._failedSuites.push(result);
        }

        if (result.status === 'disabled')
            print('# Suite was disabled:', result.fullName);
    }

    specStarted() {
        this._specCount++;
    }

    specDone(result) {
        let tapReport;
        if (result.status === 'failed') {
            globalThis._jasmineRetval = 1;
            tapReport = 'not ok';
        } else {
            tapReport = 'ok';
        }
        tapReport += ` ${this._specCount} ${result.fullName}`;
        if (result.status === 'pending' || result.status === 'disabled' ||
            result.status === 'excluded') {
            let reason = result.pendingReason || result.status;
            tapReport += ` # SKIP ${reason}`;
        }
        print(tapReport);

        // Print additional diagnostic info on failure
        if (result.status === 'failed' && result.failedExpectations) {
            result.failedExpectations.forEach(failedExpectation => {
                const output = [];
                const messageLines = failedExpectation.message.split('\n');
                output.push(`Message: ${messageLines.shift()}`);
                output.push(...messageLines.map(str => `  ${str}`));
                output.push('Stack:');
                let stackTrace = _filterStack(failedExpectation.stack).trim();
                output.push(...stackTrace.split('\n').map(str => `  ${str}`));

                if (errorsOutput.length) {
                    errorsOutput.push(
                        Array(GLib.getenv('COLUMNS') || 80).fill('―').join(''));
                }

                errorsOutput.push(`Test: ${result.fullName}`);
                errorsOutput.push(...output);
                print(output.map(l => `# ${l}`).join('\n'));
            });
        }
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
