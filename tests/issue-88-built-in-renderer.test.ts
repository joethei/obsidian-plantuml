/**
 * #88: render with the JavaScript build of PlantUML inside Obsidian,
 * without a server and without Java.
 */
import {beforeEach, describe, expect, it, vi} from "vitest";
import {Menu, Platform, request, requestUrl} from "obsidian";
import PlantumlPlugin from "../src/main";
import {renderSvg} from "../src/jsEngine";
import {BuiltInProcessor} from "../src/processors/builtInProcessor";
import {DebouncedProcessors} from "../src/processors/debouncedProcessors";
import {ServerProcessor} from "../src/processors/serverProcessor";
import {DEFAULT_SETTINGS, PlantUMLSettings, PlantUMLSettingsTab} from "../src/settings";
import {createPlugin, setTheme} from "./helpers";

vi.mock("../src/jsEngine", () => ({renderSvg: vi.fn()}));

const SOURCE = "@startuml\nA -> B\n@enduml";
const SVG = '<svg xmlns="http://www.w3.org/2000/svg"><text>ok</text></svg>';
const CONTEXT = {sourcePath: "Note.md"};

function setup(settings: Partial<PlantUMLSettings> = {}) {
    const plugin = createPlugin({settings: {builtInRenderer: true, ...settings}});
    plugin.builtInProcessor = new BuiltInProcessor(plugin);
    plugin.serverProcessor = new ServerProcessor(plugin);
    const processors = new DebouncedProcessors(plugin);
    const el = document.createElement("div");
    document.body.appendChild(el);
    return {plugin, processors, el};
}

describe("issue #88: built-in renderer", () => {
    beforeEach(() => {
        vi.mocked(renderSvg).mockResolvedValue(SVG);
    });

    it("is off by default and can be turned on in the settings", () => {
        expect(DEFAULT_SETTINGS.builtInRenderer).toBe(false);

        const definitions = new PlantUMLSettingsTab(createPlugin()).getSettingDefinitions();
        const builtIn = definitions.find(definition => definition.name === "Built-in renderer");

        expect(builtIn?.control).toMatchObject({type: "toggle", key: "builtInRenderer", defaultValue: false});
    });

    it("renders the diagram without contacting a server", async () => {
        const {processors, el} = setup();

        await processors.svg(SOURCE, el, CONTEXT);

        expect(renderSvg).toHaveBeenCalledWith(SOURCE, false);
        expect(el.querySelector(":scope > svg.puml-svg")?.textContent).toBe("ok");
        expect(el.querySelector(".puml-loading")).toBeNull();
        expect(request).not.toHaveBeenCalled();
        expect(requestUrl).not.toHaveBeenCalled();
    });

    it("renders a dark diagram in dark mode", async () => {
        const {processors, el} = setup();
        setTheme("dark");

        await processors.svg(SOURCE, el, CONTEXT);

        expect(renderSvg).toHaveBeenCalledWith(SOURCE, true);
    });

    it("renders png diagrams as svg, so that the lightbox and copy work", async () => {
        const writeText = vi.fn(async () => undefined);
        Object.defineProperty(navigator, "clipboard", {value: {writeText}, configurable: true});

        try {
            const {processors, el} = setup({defaultProcessor: "png", codeBlockProcessor: "png"});

            await processors.default(SOURCE, el, CONTEXT);

            expect(el.dataset.filetype).toBe("svg");
            expect(el.querySelector(":scope > img")).toBeNull();
            expect(el.querySelector<SVGSVGElement>(":scope > svg")?.dataset.plantumlLightboxRegistered).toBe("true");

            el.dispatchEvent(new MouseEvent("contextmenu"));
            await (Menu.lastShown as Menu).getItem("Copy diagram").callback();
            expect(writeText).toHaveBeenCalledWith(expect.stringContaining("<svg"));
        } finally {
            Reflect.deleteProperty(navigator, "clipboard");
        }
    });

    it("keeps rendering png diagrams as png when it is off", async () => {
        const {plugin, processors, el} = setup({builtInRenderer: false});
        const png = vi.fn(async (_source: string, el: HTMLElement) => {
            el.replaceChildren(document.createElement("img"));
        });
        plugin.serverProcessor = {png} as never;

        await processors.png(SOURCE, el, CONTEXT);

        expect(png).toHaveBeenCalledTimes(1);
        expect(el.dataset.filetype).toBe("png");
        expect(renderSvg).not.toHaveBeenCalled();
    });

    it("shows the error of the engine instead of staying on 'Generating PlantUML diagram'", async () => {
        vi.spyOn(console, "error").mockImplementation(() => undefined);
        vi.mocked(renderSvg).mockRejectedValue(new Error("Diagram too large for browser rendering: 8202x119 (max 8192)"));
        const {processors, el} = setup();

        await processors.svg(SOURCE, el, CONTEXT);

        expect(el.querySelector(".puml-loading")).toBeNull();
        expect(el.querySelector(".puml-error")?.textContent).toContain("Diagram too large for browser rendering: 8202x119 (max 8192)");
    });

    it("says that it has no ascii art", async () => {
        vi.spyOn(console, "error").mockImplementation(() => undefined);
        const {processors, el} = setup();

        await processors.ascii(SOURCE, el, CONTEXT);

        expect(el.querySelector(".puml-error")?.textContent).toContain("does not support ASCII Art");
        expect(renderSvg).not.toHaveBeenCalled();
        expect(requestUrl).not.toHaveBeenCalled();
    });
});

describe("issue #88: choosing the processor", () => {
    function createRealPlugin(settings: Partial<PlantUMLSettings> = {}) {
        const plugin = new PlantumlPlugin(createPlugin().app, {});
        plugin.settings = {...DEFAULT_SETTINGS, ...settings};
        plugin.serverProcessor = {} as never;
        plugin.localProcessor = {} as never;
        plugin.builtInProcessor = {} as never;
        return plugin;
    }

    it("uses the server or the local jar when it is off", () => {
        const server = createRealPlugin();
        expect(server.getProcessor()).toBe(server.serverProcessor);

        const local = createRealPlugin({localJar: "plantuml.jar"});
        expect(local.getProcessor()).toBe(local.localProcessor);
    });

    it("wins over the local jar when it is on", () => {
        const plugin = createRealPlugin({builtInRenderer: true, localJar: "plantuml.jar"});

        expect(plugin.getProcessor()).toBe(plugin.builtInProcessor);
    });

    it("is used on mobile, where there is no local jar", () => {
        const wasMobile = Platform.isMobileApp;
        Platform.isMobileApp = true;

        try {
            const plugin = createRealPlugin({builtInRenderer: true});
            expect(plugin.getProcessor()).toBe(plugin.builtInProcessor);
        } finally {
            Platform.isMobileApp = wasMobile;
        }
    });
});
