/**
 * runs the real engine and the real Viz.js, only the text measurement is faked
 */
import {beforeAll, describe, expect, it, vi} from "vitest";
import {renderSvg} from "../src/jsEngine";

type Loader = (name: string, ok: () => void, fail: (message?: string) => void) => boolean;

const CLASS_DIAGRAM = "@startuml\nclass Order\nclass Customer\nOrder --> Customer : belongs to\n@enduml";
const SEQUENCE_DIAGRAM = "@startuml\nAlice -> Bob : hello\n@enduml";

describe("the PlantUML JavaScript engine", () => {
    beforeAll(() => {
        // jsdom has no layout, the engine measures text with a canvas and with getBBox
        HTMLCanvasElement.prototype.getContext = (() => ({
            font: "",
            measureText: (text: string) => ({width: text.length * 7}),
        })) as never;
        (SVGElement.prototype as unknown as {getBBox: () => unknown}).getBBox = function (this: SVGElement) {
            return {x: 0, y: 0, width: (this.textContent ?? "").length * 7, height: 14};
        };
    });

    it("renders a diagram, whatever the line endings are", async () => {
        const svg = await renderSvg("@startuml\r\nAlice -> Bob : hello\rBob -> Alice : hi\n@enduml", false);

        expect(svg).toContain("<svg");
        expect(svg).not.toContain("Syntax Error");
        expect(svg).toBe(await renderSvg("@startuml\nAlice -> Bob : hello\nBob -> Alice : hi\n@enduml", false));
    });

    it("renders a dark diagram in dark mode", async () => {
        const light = await renderSvg(SEQUENCE_DIAGRAM, false);
        const dark = await renderSvg(SEQUENCE_DIAGRAM, true);

        expect(dark).toContain("hello");
        expect(dark).not.toBe(light);
    });

    it("uses Graphviz for the layout, not the fallback of the engine", async () => {
        const info = vi.spyOn(console, "info").mockImplementation(() => undefined);

        // the engine only says once that it falls back to the Smetana layout, this has to be the first diagram with a layout
        const svg = await renderSvg(CLASS_DIAGRAM, false);

        expect(svg).toContain("belongs to");
        expect(info).not.toHaveBeenCalled();
    });

    it("gives every overlapping call its own diagram", async () => {
        const diagrams = await Promise.all([1, 2, 3, 4, 5].map(number =>
            renderSvg(`@startuml\nAlice -> Bob : message ${number}\n@enduml`, false)));

        diagrams.forEach((svg, index) => expect(svg).toContain(`message ${index + 1}`));
    });

    it("knows the bundled themes and icons", async () => {
        const plain = await renderSvg(SEQUENCE_DIAGRAM, false);
        const themed = await renderSvg("@startuml\n!theme cerulean\nAlice -> Bob : hello\n@enduml", false);
        const icon = await renderSvg('@startuml\nrectangle "<&cloud> Cloud"\n@enduml', false);

        // the blue of the cerulean theme
        expect(plain).not.toContain("#2FA4E7");
        expect(themed).toContain("#2FA4E7");
        expect(icon).toContain("<path");
    });

    it("shows ¿name? for an emoji instead of failing the diagram", async () => {
        const svg = await renderSvg("@startuml\nAlice -> Bob : hello <:smile:>\n@enduml", false);

        expect(svg).toContain("hello");
        expect(svg).toContain("¿smile?");
    });

    it("never loads anything, not with a script tag and not from the network", async () => {
        vi.spyOn(console, "warn").mockImplementation(() => undefined);
        const fetch = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("no network"));

        const library = await renderSvg("@startuml\n!include <C4/C4_Context>\n@enduml", false);
        const url = await renderSvg("@startuml\n!include https://example.com/diagram.puml\n@enduml", false);

        expect(library).toContain("cannot include");
        expect(url).toContain("cannot include");
        expect(document.querySelector("script")).toBeNull();
        expect(fetch).not.toHaveBeenCalled();
    });

    it("answers the engine for every file, false lets the engine load the file itself", () => {
        const loader = (window as unknown as {PLANTUML_STDLIB_LOADER: Loader}).PLANTUML_STDLIB_LOADER;

        const ok = vi.fn();
        expect(loader("emoji.js", ok, vi.fn())).toBe(true);
        expect(ok).toHaveBeenCalledTimes(1);

        for (const name of ["c4.min.js", "archimate.min.js", "sprites.js"]) {
            const fail = vi.fn();
            expect(loader(name, vi.fn(), fail)).toBe(true);
            expect(fail).toHaveBeenCalledWith(`${name} is not included in the built-in renderer`);
        }
    });

    it("rejects with the message of the engine", async () => {
        const participants = Array.from({length: 200}, (_, index) => `participant P${index}`).join("\n");

        await expect(renderSvg(`@startuml\n${participants}\n@enduml`, false)).rejects.toThrow("Diagram too large");
    });
});
