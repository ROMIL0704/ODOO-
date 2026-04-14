import { unmockedOrm } from "@web/../tests/_framework/module_set.hoot";
import { getWebsiteId } from "./get_website_id.hoot";


function removeImageSrc(xmlString) {
    const doc = new DOMParser().parseFromString(xmlString, "text/html");
    for (const img of doc.getElementsByTagName("img")) {
        img.removeAttribute("src");
    }
    const elementsWithBackgroundImage = doc.querySelectorAll('[style*="background-image"]');
    for (const el of elementsWithBackgroundImage) {
        const style = el.getAttribute("style");
        const newStyle = style.replace(/background-image\s*:\s*url\([^)]+\);?/g, ""); // Remove background-image rule
        el.setAttribute("style", newStyle);
    }
    return new XMLSerializer().serializeToString(doc);
}

let websiteSnippetsPromise;
export const getWebsiteSnippets = async () => {
    if (!websiteSnippetsPromise) {
        const websiteId = await getWebsiteId();
        websiteSnippetsPromise = unmockedOrm(
            "ir.ui.view",
            "render_public_asset",
            ["website.snippets"],
            {
                context: {
                    website_id: websiteId,
                },
            },
        ).then((snippets) => removeImageSrc(snippets.trim()));
    }
    return websiteSnippetsPromise;
};
