// SPDX-License-Identifier: MIT OR LGPL-2.0-or-later
// SPDX-FileCopyrightText: 2023 Philip Chimento <philip.chimento@gmail.com>

import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import System from 'system';

describe('WeakRef', function () {
    it('works', function (done) {
        let obj = {};
        const weakRef = new WeakRef(obj);
        expect(weakRef.deref()).toBe(obj);
        obj = null;

        setTimeout(() => {
            System.gc();
            expect(weakRef.deref()).not.toBeDefined();
            done();
        });
    });

    it('works for GObjects', function (done) {
        let obj = new GObject.Object();
        const weakRef = new WeakRef(obj);
        expect(weakRef.deref()).toBe(obj);
        obj = null;

        setTimeout(() => {
            System.gc();
            expect(weakRef.deref()).not.toBeDefined();
            done();
        });
    });

    it('works for GError objects', function (done) {
        let obj = new GLib.Error(GLib.file_error_quark(), GLib.FileError.FAILED, 'x');
        const weakRef = new WeakRef(obj);
        expect(weakRef.deref()).toBe(obj);
        obj = null;

        setTimeout(() => {
            System.gc();
            expect(weakRef.deref()).not.toBeDefined();
            done();
        });
    });
});

describe('FinalizationRegistry', function () {
    let registry, callback;
    beforeEach(function () {
        callback = jasmine.createSpy('FinalizationRegistry callback');
        registry = new FinalizationRegistry(callback);
    });

    it('works', function (done) {
        let obj = {};
        registry.register(obj, 'marker');
        obj = null;
        System.gc();
        setTimeout(() => {
            expect(callback).toHaveBeenCalledOnceWith('marker');
            done();
        });
    });

    it('works if a microtask is enqueued from the callback', function (done) {
        let obj = {};
        let secondCallback = jasmine.createSpy('async callback');
        callback.and.callFake(function () {
            return Promise.resolve().then(secondCallback);
        });
        registry.register(obj, 'marker');
        obj = null;
        System.gc();
        setTimeout(() => {
            expect(callback).toHaveBeenCalled();
            expect(secondCallback).toHaveBeenCalled();
            done();
        });
    });

    it('works if the object is collected in a microtask', async function () {
        let obj = {};
        registry.register(obj, 'marker');
        await Promise.resolve();
        obj = null;
        System.gc();
        await Promise.resolve();
        expect(callback).toHaveBeenCalled();
    });

    it('works if another collection is queued from the callback', function (done) {
        let obj = {};
        let obj2 = {};
        callback.and.callFake(function () {
            obj2 = null;
            System.gc();
        });
        registry.register(obj, 'marker');
        registry.register(obj2, 'marker2');
        obj = null;
        System.gc();
        setTimeout(() => {
            expect(callback).toHaveBeenCalledTimes(2);
            done();
        });
    });
});
