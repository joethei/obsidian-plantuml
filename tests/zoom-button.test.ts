import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {setIcon} from "obsidian";
import {DebouncedProcessors} from "../src/processors/debouncedProcessors";
import {insertAsciiImage, insertImageWithMap, insertSvgImage} from "../src/functions";
import type {Processor} from "../src/processors/processor";
import {createPlugin} from "./helpers";

const SOURCE_PATH = "Diagrams/Sequence.md";
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
    <title>Sequence flow</title>
    <text x="10" y="30">Alice</text>
</svg>`;
const PNG = "iVBORw0KGgo=";

const fakeProcessor: Processor = {
    svg: async (_source, el) => insertSvgImage(el, SVG),
    png: async (_source, el) => insertImageWithMap(el, PNG, "", "encoded"),
    ascii: async (_source, el) => insertAsciiImage(el, "A -> B"),
};

let nativeOpen: ReturnType<typeof vi.fn>;
let nativeClickHandler: (event: MouseEvent) => void;

/** what Obsidian does when an image in Reading view is clicked */
function createNativeLightbox(source: HTMLImageElement) {
    const lightbox = document.body.createDiv({cls: "lightbox"});
    const wrapper = lightbox.createDiv({cls: "lightbox-content"})
        .createDiv({cls: "lightbox-media"})
        .createDiv({cls: "media-wrapper"});
    wrapper.createEl("img", {attr: {src: source.src}});
}

beforeEach(() => {
    nativeOpen = vi.fn(createNativeLightbox);
    nativeClickHandler = (event: MouseEvent) => {
        if (event.target instanceof HTMLImageElement
            && !event.target.closest(".markdown-source-view")
            && event.target.dataset.plantumlLightboxTrigger === "true") {
            nativeOpen(event.target);
        }
    };
    document.addEventListener("click", nativeClickHandler);
    vi.spyOn(window, "requestAnimationFrame").mockImplementation(callback => {
        callback(0);
        return 1;
    });
});

afterEach(() => {
    document.removeEventListener("click", nativeClickHandler);
    document.body.empty();
    vi.restoreAllMocks();
});

async function render(filetype: "png" | "svg" | "ascii", options: {livePreview?: boolean, processor?: Partial<Processor>} = {}) {
    const plugin = createPlugin({settings: {debounce: 0}});
    plugin.serverProcessor = {...fakeProcessor, ...options.processor};
    const parent = options.livePreview
        ? document.body.createDiv({cls: "markdown-source-view mod-cm6"}).createDiv({cls: "cm-embed-block"})
        : document.body.createDiv({cls: "markdown-preview-view"});
    const el = parent.createDiv();
    const processors = new DebouncedProcessors(plugin);
    await processors[filetype]("A -> B", el, {sourcePath: SOURCE_PATH});
    return {el, processors};
}

function zoomButton(el: HTMLElement) {
    return el.querySelector<HTMLButtonElement>(":scope > .puml-zoom-button");
}

function click(target: Element) {
    const event = new MouseEvent("click", {bubbles: true, cancelable: true, button: 0});
    target.dispatchEvent(event);
    return event;
}

describe("Zoom button", () => {
    it.each(["png", "svg"] as const)("is shown for %s diagrams with an accessible label", async filetype => {
        const {el} = await render(filetype);

        const button = zoomButton(el);
        expect(button).not.toBeNull();
        expect(button?.type).toBe("button");
        expect(button?.getAttribute("aria-label")).toBe("Open diagram in lightbox");
        expect(setIcon).toHaveBeenCalledWith(button, "maximize-2");
        expect(el.hasClass("puml-zoom-host")).toBe(true);
    });

    it("is not shown for ASCII diagrams", async () => {
        const {el} = await render("ascii");

        expect(zoomButton(el)).toBeNull();
        expect(el.hasClass("puml-zoom-host")).toBe(false);
    });

    it("is not shown when the diagram could not be rendered", async () => {
        vi.spyOn(console, "error").mockImplementation(() => undefined);
        const {el} = await render("png", {processor: {png: async () => { throw new Error("server down"); }}});

        expect(el.querySelector(".puml-error")).not.toBeNull();
        expect(zoomButton(el)).toBeNull();
    });

    it("opens a PNG diagram in the native Lightbox", async () => {
        const {el} = await render("png");

        const event = click(zoomButton(el) as HTMLButtonElement);

        expect(event.defaultPrevented).toBe(true);
        expect(nativeOpen).toHaveBeenCalledTimes(1);
        const image = document.querySelector<HTMLImageElement>(".lightbox .media-wrapper img");
        expect(image?.src).toBe(`data:image/png;base64,${PNG}`);
        expect(document.querySelector(".plantuml-svg-lightbox-inline")).toBeNull();
        expect(el.querySelector("[data-plantuml-lightbox-trigger]")).toBeNull();
    });

    it("opens an SVG diagram in the Lightbox with the interactive inline clone", async () => {
        const {el} = await render("svg");

        click(zoomButton(el) as HTMLButtonElement);

        expect(nativeOpen).toHaveBeenCalledTimes(1);
        const lightbox = document.querySelector<HTMLElement>(".lightbox.plantuml-svg-lightbox");
        expect(lightbox?.querySelector(".plantuml-svg-lightbox-inline text")?.textContent).toBe("Alice");
        expect(el.querySelector("[data-plantuml-lightbox-trigger]")).toBeNull();
    });

    it("opens the fallback Lightbox in Live Preview, where the native one doesn't open", async () => {
        const {el} = await render("png", {livePreview: true});

        click(zoomButton(el) as HTMLButtonElement);

        expect(nativeOpen).not.toHaveBeenCalled();
        const lightbox = document.querySelector<HTMLElement>(".lightbox[data-plantuml-lightbox-fallback='true']");
        expect(lightbox?.querySelector<HTMLImageElement>(".media-wrapper img")?.src).toBe(`data:image/png;base64,${PNG}`);
        expect(lightbox?.querySelector(".plantuml-svg-lightbox-inline")).toBeNull();
    });

    it("keeps Live Preview from handling presses on the button", async () => {
        const {el} = await render("png", {livePreview: true});
        const onPointerDown = vi.fn();
        const onMouseDown = vi.fn();
        el.parentElement?.addEventListener("pointerdown", onPointerDown);
        el.parentElement?.addEventListener("mousedown", onMouseDown);

        const button = zoomButton(el) as HTMLButtonElement;
        button.dispatchEvent(new MouseEvent("pointerdown", {bubbles: true}));
        button.dispatchEvent(new MouseEvent("mousedown", {bubbles: true}));

        expect(onPointerDown).not.toHaveBeenCalled();
        expect(onMouseDown).not.toHaveBeenCalled();
    });

    it("is not duplicated when the diagram is rendered again", async () => {
        const {el, processors} = await render("png");

        await processors.png("A -> C", el, {sourcePath: SOURCE_PATH});
        await new Promise(resolve => setTimeout(resolve, 10));

        expect(el.querySelectorAll(".puml-zoom-button")).toHaveLength(1);
    });

    it("is not part of the copied diagram", async () => {
        const {el, processors} = await render("svg");

        const {svg} = processors.getDiagram(el, "svg");
        expect(svg?.querySelector(".puml-zoom-button")).toBeNull();
    });
});
