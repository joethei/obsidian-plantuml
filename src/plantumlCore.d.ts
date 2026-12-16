declare module "@plantuml/core/plantuml.js" {
    export function renderToString(
        lines: string[],
        onSuccess: (svg: string) => void,
        onError: (message: string) => void,
        options?: { dark?: boolean; maxSvgSize?: number },
    ): void;
}

declare module "@plantuml/core/themes.js";
declare module "@plantuml/core/openiconic.js";
