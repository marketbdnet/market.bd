import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DEFAULT_FALLBACK_IMAGE,
  ensureOptimizedImageUrl,
  getOptimizedImageUrl,
  getProductThumbnailCandidates,
  getRenderableProductImages,
  isRenderableImageSrc,
  normalizeImageSrc,
} from '../src/utils/imageUtils';
import { WatermarkedImage } from '../src/components/Product/WatermarkedImage';

const SAMPLE_TINY_WEBP_DATA_URI =
  'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';

describe('Thumbnail image validation and fallback cascade', () => {
  it('filters out empty, blob, video, and malformed strings in isRenderableImageSrc', () => {
    expect(isRenderableImageSrc('')).toBe(false);
    expect(isRenderableImageSrc('   ')).toBe(false);
    expect(isRenderableImageSrc('null')).toBe(false);
    expect(isRenderableImageSrc('undefined')).toBe(false);
    expect(isRenderableImageSrc('[object Object]')).toBe(false);
    expect(isRenderableImageSrc('blob:https://marketbd.net/12345-6789')).toBe(false);
    expect(isRenderableImageSrc('data:video/mp4;base64,AAAAIGZ0eXBtcDQy')).toBe(false);
    expect(isRenderableImageSrc('https://cdn.example.com/ad-preview.mp4?v=1')).toBe(false);
    expect(isRenderableImageSrc('data:image/jpeg;base64,short')).toBe(false);

    expect(isRenderableImageSrc(SAMPLE_TINY_WEBP_DATA_URI)).toBe(true);
    expect(isRenderableImageSrc('https://images.unsplash.com/photo-1511707171634-5f897ff02aa9')).toBe(true);
    expect(isRenderableImageSrc('/assets/catalog/sub_combo_smartphones.jpg')).toBe(true);
    expect(isRenderableImageSrc('assets/catalog/sub_combo_smartphones.jpg')).toBe(true);
  });

  it('normalizes relative assets/uploads paths with leading slash', () => {
    expect(normalizeImageSrc(' assets/catalog/foo.jpg ')).toBe('/assets/catalog/foo.jpg');
    expect(normalizeImageSrc('uploads/ad1.webp')).toBe('/uploads/ad1.webp');
    expect(normalizeImageSrc('/assets/catalog/foo.jpg')).toBe('/assets/catalog/foo.jpg');
  });

  it('preserves explicit higher resolution on Unsplash URLs inside ensureOptimizedImageUrl', () => {
    const heroUrl = getOptimizedImageUrl('https://images.unsplash.com/photo-1511707171634-5f897ff02aa9', 960);
    expect(heroUrl).toContain('w=960');
    expect(ensureOptimizedImageUrl(heroUrl, 380)).toContain('w=960');
  });

  it('promotes valid secondary photos when images[0] is broken/video/blob', () => {
    const product = {
      id: 'ad-broken-cover',
      images: [
        'blob:http://localhost:3000/expired-cover',
        'https://cdn.example.com/clip.mp4',
        SAMPLE_TINY_WEBP_DATA_URI,
        'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9',
      ],
    };

    const renderable = getRenderableProductImages(product);
    expect(renderable).toEqual([
      SAMPLE_TINY_WEBP_DATA_URI,
      'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9',
    ]);

    const candidates = getProductThumbnailCandidates(product, ['/assets/catalog/sub_combo_smartphones.jpg']);
    expect(candidates).toEqual([
      SAMPLE_TINY_WEBP_DATA_URI,
      'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9',
      '/assets/catalog/sub_combo_smartphones.jpg',
      DEFAULT_FALLBACK_IMAGE,
    ]);
  });

  it('renders WatermarkedImage visibly (opacity-100) for data-URI and local assets and promotes fallback candidate if primary src is unrenderable', () => {
    const htmlWithDataUri = renderToStaticMarkup(
      React.createElement(WatermarkedImage, {
        src: SAMPLE_TINY_WEBP_DATA_URI,
        alt: 'Watch photo',
        loading: 'lazy',
      })
    );
    expect(htmlWithDataUri).toContain('opacity-100');
    expect(htmlWithDataUri).not.toContain('opacity-0');
    expect(htmlWithDataUri).toContain('src="data:image/webp;base64,');

    const htmlWithInvalidPrimary = renderToStaticMarkup(
      React.createElement(WatermarkedImage, {
        src: 'blob:http://localhost/dead-thumbnail',
        fallbackSrc: '/assets/catalog/sub_combo_smartphones.jpg',
        fallbackSrcs: [SAMPLE_TINY_WEBP_DATA_URI],
        alt: 'Phone photo',
        loading: 'lazy',
      })
    );
    expect(htmlWithInvalidPrimary).toContain('src="/assets/catalog/sub_combo_smartphones.jpg"');
    expect(htmlWithInvalidPrimary).toContain('opacity-100');
    expect(htmlWithInvalidPrimary).not.toContain('blob:');
  });
});
