export const DEFAULT_IMAGE_QUALITY = 90;
const SITE_ORIGIN = 'https://play.xbox.com';

function isProductImage({ host, pathname }: URL): boolean {
    return host === 'store-images.s-microsoft.com'
        || (host === 'm-img.xbox.com' && pathname.startsWith('/pxproduct/'))
        || (host === 'play.xbox.com' && pathname.startsWith('/media/images/v1/product/'));
}

export function withImageQuality(url: string, quality: number): string {
    let parsed: URL;
    try {
        parsed = new URL(url, SITE_ORIGIN);
    } catch {
        return url;
    }

    if (!isProductImage(parsed)) {
        return url;
    }

    parsed.searchParams.set('q', String(quality));
    return url.startsWith('/') && !url.startsWith('//') ? parsed.pathname + parsed.search + parsed.hash : parsed.href;
}

export function srcsetWithImageQuality(srcset: string, quality: number): string {
    return srcset.split(',').map(candidate => {
        const [url, ...descriptors] = candidate.trim().split(/\s+/);
        return [withImageQuality(url, quality), ...descriptors].join(' ');
    }).join(', ');
}

function rewriteProperty(prototype: object, property: 'src' | 'srcset', rewrite: (value: string) => string) {
    const descriptor = Object.getOwnPropertyDescriptor(prototype, property)!;
    Object.defineProperty(prototype, property, {
        ...descriptor,
        set(value: string) {
            descriptor.set!.call(this, rewrite(String(value)));
        },
    });
}

export function installImageQuality(quality: number) {
    const src = (value: string) => withImageQuality(value, quality);
    const srcset = (value: string) => srcsetWithImageQuality(value, quality);

    rewriteProperty(HTMLImageElement.prototype, 'src', src);
    rewriteProperty(HTMLImageElement.prototype, 'srcset', srcset);
    rewriteProperty(HTMLSourceElement.prototype, 'srcset', srcset);

    const setAttribute = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name: string, value: string) {
        if ((name === 'src' || name === 'srcset') && (this instanceof HTMLImageElement || this instanceof HTMLSourceElement)) {
            value = name === 'src' ? src(String(value)) : srcset(String(value));
        }

        return setAttribute.call(this, name, value);
    };
}
