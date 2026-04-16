import { Plugin } from "@html_editor/plugin";
import { convertCSSColorToRgba, convertRgbToHsl, convertHslToRgb } from "@web/core/utils/colors";
import { hasColor } from "@html_editor/utils/color";
import { cookie } from "@web/core/browser/cookie";
import { closestElement } from "@html_editor/utils/dom_traversal";

/**
 * Restores original colors by removing contrast adjustments.
 *
 * @param {HTMLElement} element
 */
export function stripContrastColor(element) {
    element.querySelectorAll("[data-original-color]").forEach((font) => {
        const original = font.dataset.originalColor;
        if (original) {
            font.style.color = original;
        } else {
            font.style.removeProperty("color");
        }
        font.removeAttribute("data-original-color");
    });
}

export class ContrastPlugin extends Plugin {
    static id = "contrast";

    setup() {
        const isDarkMode = cookie.get("color_scheme") === "dark";
        this.defaultBg = isDarkMode ? "rgb(38, 42, 54)" : "rgb(255, 255, 255)";
        this.normalizeFontContrast();
    }

    /**
     * Adjusts <font> colors to improve readability against background.
     */
    normalizeFontContrast() {
        const fonts = [...this.editable.querySelectorAll("font")];

        fonts.forEach((font) => {
            const color = getComputedStyle(font).color;
            const bg = this._getEffectiveBackground(font);

            const adjusted = adjustColorContrast(color, bg);
            if (!adjusted) {
                return;
            }

            // Store original color before adjusting
            font.dataset.originalColor = font.style.color || "";
            font.style.setProperty("color", adjusted, "important");
        });
    }

    /**
     * Computes effective background color for contrast calculation.
     * Checks element, ancestors, or theme default. Handles opacity.
     *
     * @param {HTMLElement} element
     * @returns {string} RGB color string
     */
    _getEffectiveBackground(element) {
        const elWithBg = closestElement(element, (el) => hasColor(el, "backgroundColor"));

        if (!elWithBg) {
            return this.defaultBg;
        }

        const bg = convertCSSColorToRgba(getComputedStyle(elWithBg).backgroundColor);
        if (bg.opacity === 0) {
            return this.defaultBg;
        }

        if (bg.opacity === 100) {
            return `rgb(${bg.red}, ${bg.green}, ${bg.blue})`;
        }

        // Blend with default for transparency
        const base = convertCSSColorToRgba(this.defaultBg);
        const a = bg.opacity / 100;
        const r = Math.round(bg.red * a + base.red * (1 - a));
        const g = Math.round(bg.green * a + base.green * (1 - a));
        const b = Math.round(bg.blue * a + base.blue * (1 - a));
        return `rgb(${r}, ${g}, ${b})`;
    }
}

const srgbToLin = (v) =>
    v / 255 <= 0.04045 ? v / 255 / 12.92 : Math.pow((v / 255 + 0.055) / 1.055, 2.4);

const lum = ([r, g, b]) => 0.2126 * srgbToLin(r) + 0.7152 * srgbToLin(g) + 0.0722 * srgbToLin(b);

const contrast = (fg, bgColor) => {
    const hi = Math.max(lum(fg), lum(bgColor));
    const lo = Math.min(lum(fg), lum(bgColor));
    return (hi + 0.05) / (lo + 0.05);
};

/**
 * Adjusts color lightness to improve contrast against background.
 * Uses binary search for optimal lightness.
 *
 * @param {string} color - CSS color
 * @param {string} background - CSS background color
 * @returns {string|null} Adjusted color or null if no change needed
 */
export function adjustColorContrast(color, background) {
    const parsedColor = convertCSSColorToRgba(color);
    if (!parsedColor) {
        return null;
    }
    const parsedBg = convertCSSColorToRgba(background);
    if (!parsedBg) {
        return null;
    }

    const fg = [parsedColor.red, parsedColor.green, parsedColor.blue];
    const bg = [parsedBg.red, parsedBg.green, parsedBg.blue];

    // Early exit: contrast already sufficient
    const minContrast = 2;
    if (contrast(fg, bg) >= minContrast) {
        return null;
    }

    const hsl = convertRgbToHsl(fg[0], fg[1], fg[2]);
    if (!hsl) {
        return null;
    }
    const { hue: h, saturation: s, lightness: l } = hsl; // h in [0, 360], s,l in [0, 100]

    // Adjust lightness toward the opposite end from the background
    // If the background is light, push the color darker (dir = -1).
    // If the background is dark,  push the color lighter (dir = +1).
    const dir = lum(bg) > 0.5 ? -1 : 1;
    const MAX_DELTA = 50;

    let low = 0,
        high = Math.min(MAX_DELTA, dir === -1 ? l : 100 - l), // operate in [0, 100] space
        bestL = l;
    for (let i = 0; i < 15; i++) {
        if (high - low < 0.2) {
            break;
        }

        const delta = (low + high) / 2;
        const lCandidate = l + dir * delta;
        const rgb = convertHslToRgb(h, s, lCandidate);
        if (rgb && contrast([rgb.red, rgb.green, rgb.blue], bg) >= minContrast) {
            bestL = lCandidate;
            high = delta;
        } else {
            low = delta;
        }
    }

    const result = convertHslToRgb(h, s, bestL);
    if (!result) {
        return null;
    }
    return `rgb(${result.red}, ${result.green}, ${result.blue})`;
}
