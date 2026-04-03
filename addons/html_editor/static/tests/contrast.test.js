import { describe, expect, test } from "@odoo/hoot";
import { adjustColorContrast } from "@html_editor/main/font/contrast_plugin";

const lightModeTests = [
    {
        name: "pure white on white, darken",
        input: ["rgb(255,255,255)", "rgb(255,255,255)"],
        expected: "rgb(183, 183, 183)",
    },
    {
        name: "very light gray on white, darken",
        input: ["rgb(240,240,240)", "rgb(255,255,255)"],
        expected: "rgb(183, 183, 183)",
    },
    {
        name: "light blue on very light bg, darken",
        input: ["rgb(200,220,255)", "rgb(250,250,250)"],
        expected: "rgb(137, 180, 255)",
    },
    {
        name: "light pastel green on white, darken",
        input: ["rgb(210,240,210)", "rgb(255,255,255)"],
        expected: "rgb(103, 204, 103)",
    },
    {
        name: "very dark red on light background, no change",
        input: ["rgb(21,4,4)", "rgb(255, 255, 255)"],
        expected: null,
    },
    {
        name: "dark blue on white, no change",
        input: ["rgb(0,50,100)", "rgb(255, 255, 255)"],
        expected: null,
    },
    {
        name: "very light pink on white, darken",
        input: ["rgb(255,200,220)", "rgb(255, 255, 255)"],
        expected: "rgb(255, 152, 190)",
    },
    {
        name: "very light yellow on white, darken",
        input: ["rgb(255,239,198)", "rgb(255, 255, 255)"],
        expected: "rgb(238, 171, 0)",
    },
    {
        name: "medium green on light background, no change",
        input: ["rgb(100,150,80)", "rgb(255, 255, 255)"],
        expected: null,
    },
    {
        name: "black on white, no change",
        input: ["rgb(0,0,0)", "rgb(255,255,255)"],
        expected: null,
    },
    {
        name: "strong blue on white, no change",
        input: ["rgb(0,0,255)", "rgb(255,255,255)"],
        expected: null,
    },
    {
        name: "invalid fg, null",
        input: ["invalid", "rgb(255,255,255)"],
        expected: null,
    },
    {
        name: "invalid bg, null",
        input: ["rgb(0,0,0)", "invalid"],
        expected: null,
    },
];

const darkModeTests = [
    {
        name: "very dark red on dark background, lighten",
        input: ["rgb(21,4,4)", "rgb(38, 42, 54)"],
        expected: "rgb(170, 32, 32)",
    },
    {
        name: "dark blue on dark background, lighten",
        input: ["rgb(0,50,100)", "rgb(38, 42, 54)"],
        expected: "rgb(0, 86, 173)",
    },
    {
        name: "medium orange on dark background, no change",
        input: ["rgb(200,120,50)", "rgb(38, 42, 54)"],
        expected: null,
    },
    {
        name: "pure black on black, lighten",
        input: ["rgb(0,0,0)", "rgb(0,0,0)"],
        expected: "rgb(64, 64, 64)",
    },
    {
        name: "very dark gray on dark bg, lighten",
        input: ["rgb(20,20,20)", "rgb(38, 42, 54)"],
        expected: "rgb(88, 88, 88)",
    },
    {
        name: "dark purple on dark bg, lighten",
        input: ["rgb(40,0,60)", "rgb(38, 42, 54)"],
        expected: "rgb(137, 0, 205)",
    },
    {
        name: "white on black, no change",
        input: ["rgb(255,255,255)", "rgb(0,0,0)"],
        expected: null,
    },
    {
        name: "bright yellow on black, no change",
        input: ["rgb(255,255,0)", "rgb(0,0,0)"],
        expected: null,
    },
];

function testContrast(cases) {
    for (const { name, input, expected } of cases) {
        test(name, () => {
            const result = adjustColorContrast(...input);
            expect(result).toBe(expected);
        });
    }
}

describe("Light background", () => {
    testContrast(lightModeTests);
});

describe("Dark background", () => {
    testContrast(darkModeTests);
});
