import {renderToString} from "@plantuml/core/plantuml.js";
import * as Viz from "@viz-js/viz";
// these register their data on the global object, where the engine looks for it
import "@plantuml/core/themes.js";
import "@plantuml/core/openiconic.js";

interface EngineGlobals {
    PLANTUML_VIZ?: unknown;
    PLANTUML_STDLIB_LOADER?: (name: string, ok: () => void, fail: (message?: string) => void) => boolean;
}

// too big for the bundle, without its data the engine shows ¿name? for an emoji instead of failing the diagram
const LEFT_OUT = ["emoji.js"];

const engineGlobals = window as unknown as EngineGlobals;
// without Viz.js the engine falls back to its own layout, which places the elements differently than Graphviz
engineGlobals.PLANTUML_VIZ = Viz;
// the engine loads missing support files and standard libraries with a script tag, never let it do that
engineGlobals.PLANTUML_STDLIB_LOADER = (name, ok, fail) => {
    if (LEFT_OUT.includes(name)) {
        ok();
    } else {
        fail(`${name} is not included in the built-in renderer`);
    }
    return true;
};

export function renderSvg(source: string, dark: boolean): Promise<string> {
    return new Promise((resolve, reject) => {
        renderToString(source.split(/\r\n|\r|\n/), resolve, (message) => reject(new Error(message)), {dark});
    });
}
