import PlantumlPlugin from "../main";
import {Processor, ProcessorContext} from "./processor";
import {insertSvgImage} from "../functions";

/**
 * renders with the JavaScript build of PlantUML, inside Obsidian.
 * needs no server and no Java, but only knows svg.
 */
export class BuiltInProcessor implements Processor {
    plugin: PlantumlPlugin;

    constructor(plugin: PlantumlPlugin) {
        this.plugin = plugin;
    }

    svg = async(source: string, el: HTMLElement, _: ProcessorContext) => {
        // the engine is several megabytes, only start it once a diagram needs it
        const engine = await import("../jsEngine");
        const image = await engine.renderSvg(source, activeDocument.body.hasClass('theme-dark'));
        insertSvgImage(el, image);
    }

    png = this.svg;

    ascii = async(_source: string, _el: HTMLElement, _: ProcessorContext) => {
        throw new Error('The built-in renderer does not support ASCII Art.\nTurn off the "Built-in renderer" setting to use a server or a local JAR.');
    }
}
