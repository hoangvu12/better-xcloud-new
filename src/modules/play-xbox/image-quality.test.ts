import { describe, expect, test } from "bun:test";
import { srcsetWithImageQuality, withImageQuality } from "./image-quality";

describe("withImageQuality", () => {
    test("sets the quality on store images, keeping the site's size and format", () => {
        expect(withImageQuality('https://store-images.s-microsoft.com/image/apps.1.2?w=340&h=192&format=jpg', 50))
            .toBe('https://store-images.s-microsoft.com/image/apps.1.2?w=340&h=192&format=jpg&q=50');
    });

    test("replaces the site's q=100 on its product image proxies, keeping relative URLs relative", () => {
        expect(withImageQuality('/media/images/v1/product/image/apps.1.2?imwidth=620&blurSigma=0&q=100', 30))
            .toBe('/media/images/v1/product/image/apps.1.2?imwidth=620&blurSigma=0&q=30');
        expect(withImageQuality('https://m-img.xbox.com/pxproduct/image/apps.1.2?imwidth=620&blurSigma=0&q=100', 30))
            .toBe('https://m-img.xbox.com/pxproduct/image/apps.1.2?imwidth=620&blurSigma=0&q=30');
    });

    test("leaves other images alone", () => {
        for (const url of ['https://images-eds-ssl.xboxlive.com/image?url=abc&format=webp', '/media/images/v1/gamerpic/abc?imwidth=64', '/assets/logo.svg', 'data:image/png;base64,AAAA']) {
            expect(withImageQuality(url, 30)).toBe(url);
        }
    });
});

describe("srcsetWithImageQuality", () => {
    test("sets the quality on every store image candidate, keeping descriptors", () => {
        expect(srcsetWithImageQuality('https://store-images.s-microsoft.com/image/a?w=340 1x, https://store-images.s-microsoft.com/image/a?w=680 2x', 40))
            .toBe('https://store-images.s-microsoft.com/image/a?w=340&q=40 1x, https://store-images.s-microsoft.com/image/a?w=680&q=40 2x');
    });
});
