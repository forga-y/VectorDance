import type {
  CompiledRigAssets,
  CompiledTextureLayer,
  LayeredRigManifest,
  Rect2D,
} from '../types/engine';

function loadImageFromSvg(markup: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const blob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to rasterize SVG layer'));
    };
    img.src = url;
  });
}

function buildStandaloneSvg(
  defsHtml: string,
  innerHtml: string,
  bounds: Rect2D,
  extraTransform?: string
): string {
  const vb = `${bounds.x} ${bounds.y} ${bounds.w} ${bounds.h}`;
  const body = extraTransform ? `<g transform="${extraTransform}">${innerHtml}</g>` : innerHtml;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="${bounds.w}" height="${bounds.h}">${defsHtml}${body}</svg>`;
}

/**
 * Rasterizes an SVG layer into a Premultiplied-Alpha-clean canvas ready for
 * WebGL2 `UNPACK_PREMULTIPLY_ALPHA_WEBGL` texture upload.
 */
async function compileLayerCanvas(
  id: string,
  defsHtml: string,
  innerHtml: string,
  bounds: Rect2D,
  texScale: number,
  extraTransform?: string
): Promise<CompiledTextureLayer> {
  const texW = Math.max(2, Math.ceil(bounds.w * texScale));
  const texH = Math.max(2, Math.ceil(bounds.h * texScale));
  const svg = buildStandaloneSvg(defsHtml, innerHtml, bounds, extraTransform);
  const img = await loadImageFromSvg(svg);
  const canvas = document.createElement('canvas');
  canvas.width = texW;
  canvas.height = texH;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.drawImage(img, 0, 0, texW, texH);
  }
  return { id, canvas, x: bounds.x, y: bounds.y, w: bounds.w, h: bounds.h, texW, texH };
}

/**
 * Semantic SVG Asset Compiler.
 * Uses explicit `data-part` selectors (zero brittle `attributes.length === 0` guessing!).
 */
export async function compileLayeredSvgAsset(
  manifest: LayeredRigManifest
): Promise<CompiledRigAssets> {
  const res = await fetch(manifest.svgUrl);
  if (!res.ok) {
    throw new Error(`Failed to fetch SVG asset "${manifest.svgUrl}" (${res.status})`);
  }
  const rawSvg = await res.text();
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawSvg, 'image/svg+xml');
  const svgEl = doc.querySelector('svg');
  if (!svgEl) {
    throw new Error(`Invalid SVG document at "${manifest.svgUrl}"`);
  }

  const defsEl = svgEl.querySelector('defs');
  const defsHtml = defsEl ? defsEl.outerHTML : '';
  const { selectors, bounds, texScale } = manifest;

  const getOuter = (sel: string): string => svgEl.querySelector(sel)?.outerHTML ?? '';
  const headEl = svgEl.querySelector(selectors.head);
  const headTransform = headEl?.getAttribute('transform') ?? undefined;
  const braidContainer = svgEl.querySelector(selectors.braidContainer);
  const braidTransform = braidContainer?.getAttribute('transform') ?? undefined;
  const pelvisEl = svgEl.querySelector(selectors.pelvisContainer);

  // Split head cleanly into base cranium, face, sclera mask, left/right irises, and front hair
  let headBaseHtml = '';
  let headFaceHtml = '';
  let headFrontHairHtml = '';
  let eyesScleraHtml = '';
  let irisLeftHtml = '';
  let irisRightHtml = '';
  let eyesDefsHtml = '';
  let browLeftHtml = '';
  let browRightHtml = '';
  let mouthHtml = '';

  if (headEl) {
    for (const ch of Array.from(headEl.children)) {
      const part = ch.getAttribute('data-part');
      const isHair = ch.hasAttribute('data-hair');
      if (part === 'head-heart') {
        headBaseHtml += ch.outerHTML;
      } else if (isHair) {
        headFrontHairHtml += ch.outerHTML;
      } else if (part === 'eyes-serene') {
        // Extract real sclera mask, irises, and static lash/crease contours
        const eyeDefs = ch.querySelector('defs');
        if (eyeDefs) eyesDefsHtml = eyeDefs.outerHTML;
        const irisL = ch.querySelector('[data-part="iris-left"]');
        const irisR = ch.querySelector('[data-part="iris-right"]');
        if (irisL) irisLeftHtml = `<g>${irisL.innerHTML}</g>`;
        if (irisR) irisRightHtml = `<g>${irisR.innerHTML}</g>`;

        // Keep sclera paths as crisp stencil mask source
        for (const ec of Array.from(ch.children)) {
          const fill = ec.getAttribute('fill');
          if (ec.tagName.toLowerCase() === 'path' && fill?.toLowerCase() === '#ffffff') {
            eyesScleraHtml += ec.outerHTML;
          }
        }
        // Keep base eye frame + white sclera + lashes in headFace (irises move independently!)
        const eyeClone = ch.cloneNode(true) as Element;
        eyeClone.querySelector('[data-part="iris-left"]')?.remove();
        eyeClone.querySelector('[data-part="iris-right"]')?.remove();
        headFaceHtml += eyeClone.outerHTML;
      } else if (part === 'brow-left') {
        browLeftHtml += ch.outerHTML;
      } else if (part === 'brow-right') {
        browRightHtml += ch.outerHTML;
      } else if (part === 'mouth-static') {
        mouthHtml += ch.outerHTML;
      } else {
        headFaceHtml += ch.outerHTML;
      }
    }
  }

  // Strip legs from pelvis container to keep pelvis rigid
  let pelvisHtml = '';
  if (pelvisEl) {
    const clone = pelvisEl.cloneNode(true) as Element;
    clone.querySelector(selectors.legLeft)?.remove();
    clone.querySelector(selectors.legRight)?.remove();
    pelvisHtml = clone.innerHTML;
  }

  // Explicit semantic foot/shoe extraction: bundle hidden bare-foot anatomy WITH its shoe
  // so skin foot never stays welded to the shin mesh and peeks out during ankle rotation!
  const legLeftEl = svgEl.querySelector(selectors.legLeft);
  const legRightEl = svgEl.querySelector(selectors.legRight);
  const bareFootSel = '[data-anatomy^="bare-foot"]';
  const bareFootLeftHtml = legLeftEl?.querySelector(bareFootSel)?.outerHTML ?? '';
  const bareFootRightHtml = legRightEl?.querySelector(bareFootSel)?.outerHTML ?? '';
  const shoeLeftHtml = `${bareFootLeftHtml}${legLeftEl?.querySelector(selectors.shoeLeft)?.outerHTML ?? ''}`;
  const shoeRightHtml = `${bareFootRightHtml}${legRightEl?.querySelector(selectors.shoeRight)?.outerHTML ?? ''}`;

  const stripFootAndShoe = (container: Element, shoeSel: string): string => {
    const clone = container.cloneNode(true) as Element;
    clone.querySelector(bareFootSel)?.remove();
    clone.querySelector(shoeSel)?.remove();
    return clone.innerHTML;
  };
  const legLeftSkinHtml = legLeftEl ? stripFootAndShoe(legLeftEl, selectors.shoeLeft) : '';
  const legRightSkinHtml = legRightEl ? stripFootAndShoe(legRightEl, selectors.shoeRight) : '';

  const armLeftHtml = `${getOuter(selectors.wristStubLeft)}${getOuter(selectors.sleeveLeft)}`;
  const armRightHtml = `${getOuter(selectors.wristStubRight)}${getOuter(selectors.sleeveRight)}`;
  const neckCollarHtml = `${getOuter(selectors.collarBack)}${getOuter(selectors.neckShoulders)}`;
  const bodiceShellHtml = getOuter(selectors.bodice);
  const bodiceFrontHtml = getOuter(selectors.accents);
  const bodiceBackHtml = selectors.bodiceBack ? getOuter(selectors.bodiceBack) : '';
  const handLeftBackHtml = selectors.handLeftBack ? getOuter(selectors.handLeftBack) : '';
  const handRightBackHtml = selectors.handRightBack ? getOuter(selectors.handRightBack) : '';

  const [
    hairBack,
    pelvis,
    neckCollar,
    bodice,
    bodiceFront,
    bodiceBack,
    headBase,
    headFace,
    headFrontHair,
    headEyesSclera,
    headIrisLeft,
    headIrisRight,
    headBrowLeft,
    headBrowRight,
    headMouth,
    handLeft,
    handLeftBack,
    handRight,
    handRightBack,
    shoeLeft,
    shoeRight,
    armLeftSleeve,
    armRightSleeve,
    legLeftSkin,
    legRightSkin,
    skirtBack,
    skirtFront,
    braidLeft,
    braidRight,
  ] = await Promise.all([
    compileLayerCanvas('hairBack', defsHtml, getOuter(selectors.hairBack), bounds.hairBack, texScale),
    compileLayerCanvas('pelvis', defsHtml, pelvisHtml, bounds.pelvis, texScale),
    compileLayerCanvas('neckCollar', defsHtml, neckCollarHtml, bounds.neckCollar, texScale),
    compileLayerCanvas('bodice', defsHtml, bodiceShellHtml, bounds.bodice, texScale),
    bodiceFrontHtml
      ? compileLayerCanvas('bodiceFront', defsHtml, bodiceFrontHtml, bounds.bodice, texScale)
      : Promise.resolve(null),
    bodiceBackHtml
      ? compileLayerCanvas('bodiceBack', defsHtml, bodiceBackHtml, bounds.bodice, texScale)
      : Promise.resolve(null),
    compileLayerCanvas('headBase', defsHtml, headBaseHtml, bounds.head, texScale, headTransform),
    compileLayerCanvas('headFace', defsHtml + eyesDefsHtml, headFaceHtml, bounds.head, texScale, headTransform),
    compileLayerCanvas('headFrontHair', defsHtml, headFrontHairHtml, bounds.head, texScale, headTransform),
    eyesScleraHtml
      ? compileLayerCanvas('headEyesSclera', defsHtml + eyesDefsHtml, eyesScleraHtml, bounds.head, texScale, headTransform)
      : Promise.resolve(null),
    irisLeftHtml
      ? compileLayerCanvas('headIrisLeft', defsHtml + eyesDefsHtml, irisLeftHtml, bounds.head, texScale, headTransform)
      : Promise.resolve(null),
    irisRightHtml
      ? compileLayerCanvas('headIrisRight', defsHtml + eyesDefsHtml, irisRightHtml, bounds.head, texScale, headTransform)
      : Promise.resolve(null),
    browLeftHtml
      ? compileLayerCanvas('headBrowLeft', defsHtml, browLeftHtml, bounds.head, texScale, headTransform)
      : Promise.resolve(null),
    browRightHtml
      ? compileLayerCanvas('headBrowRight', defsHtml, browRightHtml, bounds.head, texScale, headTransform)
      : Promise.resolve(null),
    mouthHtml
      ? compileLayerCanvas('headMouth', defsHtml, mouthHtml, bounds.head, texScale, headTransform)
      : Promise.resolve(null),
    compileLayerCanvas('handLeft', defsHtml, getOuter(selectors.handLeft), bounds.handLeft, texScale),
    handLeftBackHtml
      ? compileLayerCanvas('handLeftBack', defsHtml, handLeftBackHtml, bounds.handLeft, texScale)
      : Promise.resolve(null),
    compileLayerCanvas('handRight', defsHtml, getOuter(selectors.handRight), bounds.handRight, texScale),
    handRightBackHtml
      ? compileLayerCanvas('handRightBack', defsHtml, handRightBackHtml, bounds.handRight, texScale)
      : Promise.resolve(null),
    compileLayerCanvas('shoeLeft', defsHtml, shoeLeftHtml, bounds.shoeLeft, texScale),
    compileLayerCanvas('shoeRight', defsHtml, shoeRightHtml, bounds.shoeRight, texScale),
    compileLayerCanvas('armLeftSleeve', defsHtml, armLeftHtml, bounds.armLeftSleeve, texScale),
    compileLayerCanvas('armRightSleeve', defsHtml, armRightHtml, bounds.armRightSleeve, texScale),
    compileLayerCanvas('legLeftSkin', defsHtml, legLeftSkinHtml, bounds.legLeftSkin, texScale),
    compileLayerCanvas('legRightSkin', defsHtml, legRightSkinHtml, bounds.legRightSkin, texScale),
    compileLayerCanvas('skirtBack', defsHtml, getOuter(selectors.skirtBack), bounds.skirtBack, texScale),
    compileLayerCanvas('skirtFront', defsHtml, getOuter(selectors.skirtFront), bounds.skirtFront, texScale),
    compileLayerCanvas('braidLeft', defsHtml, getOuter(selectors.braidLeft), bounds.braidLeft, texScale, braidTransform),
    compileLayerCanvas('braidRight', defsHtml, getOuter(selectors.braidRight), bounds.braidRight, texScale, braidTransform),
  ]);

  return {
    manifest,
    hairBack,
    pelvis,
    neckCollar,
    bodice,
    bodiceFront,
    bodiceBack,
    headBase,
    headFace,
    headFrontHair,
    headEyesSclera,
    headIrisLeft,
    headIrisRight,
    headBrowLeft,
    headBrowRight,
    headMouth,
    handLeft,
    handLeftBack,
    handRight,
    handRightBack,
    shoeLeft,
    shoeRight,
    armLeftSleeve,
    armRightSleeve,
    legLeftSkin,
    legRightSkin,
    skirtBack,
    skirtFront,
    braidLeft,
    braidRight,
  };
}
