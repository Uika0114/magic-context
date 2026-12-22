// The RP fork supplies prose only. Bundle these sources with the single Pi extension.
import historian from "./historian.md" with { type: "text" };
import editor from "./historian-editor.md" with { type: "text" };
import recomp from "./structural-recomp.md" with { type: "text" };

export const rpTemplates = { historian, editor, recomp };
