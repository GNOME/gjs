// SPDX-License-Identifier: MIT OR LGPL-2.0-or-later
// SPDX-FileCopyrightText: 2020 Evan Welsh <contact@evanwelsh.com>

declare var moduleGlobalThis: Global;

declare var atob: (text: string) => string;
declare var compileInternalModule: CompileFunc;
declare var compileModule: CompileFunc;
declare var getRegistry: (global: Global) => Map<string, Module>;
declare var getSourceMapRegistry:
    (global: Global) => Map<string, SourceMapConsumer>;
declare var internalWarning: (log: string) => void;
declare var loadResourceOrFile: (uri: string) => string;
declare var loadResourceOrFileAsync: (uri: string) => Promise<string>;
declare var moduleKey: (specifier: string, type: ModuleType) => string;
declare var parseURI: (uri: string) => Uri;
declare var resolveRelativeResourceOrFile:
    (uri: string, relativePath: string) => Uri;
declare var setGlobalModuleLoader:
    (global: Global, loader: ModuleLoaderInterface) => void;
declare var setModulePrivate: (module: Module, private: object) => void;
declare var uriExists: (uri: string) => boolean;

/**
 * Use '__internal: never' to prevent any object from being type compatible with
 * Module because it is an internal type.
 */
declare type Module = { __internal: never };
declare type ModuleType = 'unknown' | 'javascript' | 'json';
declare type Global = typeof globalThis;
declare type SchemeHandler = {
    load(uri: Uri): string;
    loadAsync(uri: Uri): Promise<string>;
};
declare interface ModuleLoaderInterface {
    moduleLoadHook(id: string, uri: string): Module;
    moduleResolveHook(priv: object | null, specifier: string, type: ModuleType): Module;
    moduleResolveAsyncHook?(priv: object | null, specifier: string, type: ModuleType): Promise<Module>;
}

declare type Query = { [key: string]: string | undefined };
declare type CompileFunc = (uri: string, source: string, type: ModuleType) => Module;
declare type ResolvedModule = [Module, string, string];
declare type SourceMapConsumer =
    import('./source-map/source-map-consumer.js').SourceMapConsumer;

declare type ParsedObject = Record<string, any>;
declare type SpecifierMap = [key: string, value: Uri | null][];
declare type Scopes = [key: string, value: SpecifierMap][];

declare type Uri = {
    uri: string;
    uriWithQuery: string;
    scheme: string;
    host: string;
    path: string;
    query: Query;
};
