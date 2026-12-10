import type { Rig, SceneNode } from '../../../engine/types';
import { parseSvgToScene } from '../../../engine/parseSvgToScene';

/**
 * Pure-code animated medical vector illustration explaining how laboratories detect
 * antibodies (Indirect ELISA / Immunofluorescence Assay), built in the exact lineless
 * visual grammar of:
 *  - "Fever in Bed" (Storyset Amico Isometric): 100% lineless 30° isometric planes,
 *    #f5f5f5/#e0e0e0 floor shadows, #BA68C8 primary accent sculpted purely with black/white
 *    opacity layers, #455a64/#37474f/#263238 slate furniture, organic #BA68C8 plant with
 *    white veins, and lineless 3/4 Amico character (#ffa8a7 skin, #f28f8f triangular nose
 *    & blushes, #b16668 mouth, lush wavy #263238 hair).
 *  - "Single-Cell Bacterium": 100% lineless rounded geometric capsules with crisp 45°
 *    diagonal two-tone splits (#6666FF/#473DCC, #CCDDFF/#99BBFF, #6B77E8/#4B5BE4,
 *    #342CA7/#17174D), S-curve flagella, and lock-and-key molecular specificity.
 */
const ANTIBODY_DETECTION_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500">
  <defs>
    <!-- Optical lens interior clip -->
    <clipPath id="elisaLensClip">
      <circle cx="354" cy="134" r="90"/>
    </clipPath>
    <!-- Two-tone 45° lower-half clip for Bacterium-style circular lens bezel -->
    <clipPath id="elisaLensLowerHalf">
      <rect x="-120" y="0" width="240" height="120"/>
    </clipPath>
    <!-- Two-tone 45° capsule clip for miniature Single-Cell Bacterium antigens -->
    <clipPath id="elisaAntigenClip">
      <rect x="-16" y="-10" width="32" height="20" rx="10"/>
    </clipPath>
    <clipPath id="elisaAntigenLower">
      <rect x="-24" y="0" width="48" height="24"/>
    </clipPath>
    <!-- Silky harmonized studio & optical gradients (Amico #BA68C8 + Bacterium #6666FF/#CCDDFF + Coral #ffa8a7) -->
    <linearGradient id="elisaTableGrad" x1="15%" y1="5%" x2="85%" y2="95%">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="58%" stop-color="#F7F8FC"/>
      <stop offset="100%" stop-color="#EEF1F7"/>
    </linearGradient>
    <linearGradient id="elisaFluidGrad" x1="12%" y1="4%" x2="88%" y2="96%">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="48%" stop-color="#F1F5FF"/>
      <stop offset="100%" stop-color="#DCE7FF"/>
    </linearGradient>
    <linearGradient id="elisaConeGrad" x1="5%" y1="100%" x2="62%" y2="0%">
      <stop offset="0%" stop-color="#BA68C8" stop-opacity="0.34"/>
      <stop offset="46%" stop-color="#6666FF" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="#CCDDFF" stop-opacity="0.02"/>
    </linearGradient>
    <radialGradient id="elisaSignalGrad" cx="50%" cy="44%" r="58%">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.88"/>
      <stop offset="26%" stop-color="#ffa8a7" stop-opacity="0.52"/>
      <stop offset="60%" stop-color="#BA68C8" stop-opacity="0.26"/>
      <stop offset="100%" stop-color="#6666FF" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="elisaBeaconGrad" cx="34%" cy="30%" r="68%">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="36%" stop-color="#ffa8a7"/>
      <stop offset="78%" stop-color="#f28f8f"/>
      <stop offset="100%" stop-color="#BA68C8"/>
    </radialGradient>
    <linearGradient id="elisaMeterGrad" x1="0%" y1="100%" x2="0%" y2="0%">
      <stop offset="0%" stop-color="#6666FF"/>
      <stop offset="52%" stop-color="#BA68C8"/>
      <stop offset="100%" stop-color="#ffa8a7"/>
    </linearGradient>
    <linearGradient id="elisaWellGlowGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#CCDDFF"/>
      <stop offset="50%" stop-color="#6666FF"/>
      <stop offset="100%" stop-color="#BA68C8"/>
    </linearGradient>
    <linearGradient id="elisaGlassSheen" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.65"/>
      <stop offset="50%" stop-color="#FFFFFF" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
    </linearGradient>
  </defs>

  <!-- 1. ISOMETRIC FLOOR & CAST SHADOWS (exact Fever in Bed #f5f5f5 / #e0e0e0 grammar) -->
  <g id="Floor">
    <ellipse cx="248" cy="364" rx="236" ry="122" fill="#f5f5f5"/>
  </g>

  <g id="Shadows">
    <!-- Crisp 30° isometric bench footprint shadow -->
    <path d="M126,356 L220,302 C224,299.6 230,299.6 234,302 L404,400 C408,402.4 408,406 404,408.4 L310,462.4 C306,464.8 300,464.8 296,462.4 L126,364.4 C122,362 122,358.4 126,356 Z" fill="#e0e0e0"/>
    <!-- Scientist feet & plant floor contact shadows -->
    <ellipse cx="155" cy="356" rx="34" ry="17" fill="#e0e0e0"/>
    <ellipse cx="86" cy="356" rx="30" ry="15" fill="#e0e0e0"/>
  </g>

  <!-- 2. FLOATING AMBIENT MICRO-PARTICLES (Fever in Bed air-space balance) -->
  <g id="AmbientMicrobe1">
    <g transform="translate(86 122)">
      <circle cx="0" cy="0" r="6.2" fill="#f28f8f"/>
      <circle cx="-1.9" cy="-1.9" r="1.5" fill="#ffa8a7"/>
      <circle cx="2.1" cy="1.8" r="1.1" fill="#b16668"/>
      <rect x="-1.1" y="-11" width="2.2" height="4.8" rx="1.1" fill="#BA68C8"/>
      <rect x="-1.1" y="6.2" width="2.2" height="4.8" rx="1.1" fill="#BA68C8"/>
      <rect x="-11" y="-1.1" width="4.8" height="2.2" rx="1.1" fill="#BA68C8"/>
      <rect x="6.2" y="-1.1" width="4.8" height="2.2" rx="1.1" fill="#BA68C8"/>
      <rect x="-1.1" y="-10.5" width="2.2" height="4.5" rx="1.1" transform="rotate(45)" fill="#BA68C8"/>
      <rect x="-1.1" y="6" width="2.2" height="4.5" rx="1.1" transform="rotate(45)" fill="#BA68C8"/>
      <rect x="-1.1" y="-10.5" width="2.2" height="4.5" rx="1.1" transform="rotate(-45)" fill="#BA68C8"/>
      <rect x="-1.1" y="6" width="2.2" height="4.5" rx="1.1" transform="rotate(-45)" fill="#BA68C8"/>
    </g>
  </g>
  <g id="AmbientMicrobe2">
    <g transform="translate(116 86) rotate(-45)">
      <rect x="-9" y="-4" width="18" height="8" rx="4" fill="#6666FF"/>
      <rect x="-9" y="0" width="18" height="4" rx="2" fill="#473DCC"/>
      <rect x="-10.5" y="-5.5" width="21" height="11" rx="5.5" fill="none" stroke="#CCDDFF" stroke-width="2"/>
    </g>
  </g>

  <!-- 3. SIGNATURE FEVER-IN-BED ORGANIC POTTED PLANT (lineless #BA68C8 + white veins) -->
  <g id="Plants">
    <g id="plantLeaves">
      <!-- Back tall leaf -->
      <path d="M84,322 C79,296 71,264 56,246 C50,239 58,231 68,240 C83,254 91,284 90,322 Z" fill="#BA68C8"/>
      <path d="M84,322 C79,296 71,264 56,246 C50,239 58,231 68,240 C83,254 91,284 90,322 Z" fill="#000000" opacity="0.15"/>
      <path d="M86,315 C83,290 74,262 61,244" fill="none" stroke="#ffffff" stroke-width="1.1" stroke-linecap="round"/>
      <!-- Sweeping left organic leaf -->
      <path d="M81,326 C64,316 42,302 36,283 C33,273 43,267 54,274 C69,284 80,302 86,326 Z" fill="#BA68C8"/>
      <path d="M82,322 C68,308 53,294 42,278" fill="none" stroke="#ffffff" stroke-width="1.05" stroke-linecap="round"/>
      <!-- Right arching leaf -->
      <path d="M88,324 C95,298 106,276 116,266 C122,260 126,269 120,280 C112,296 102,312 93,326 Z" fill="#BA68C8"/>
      <path d="M88,324 C95,298 106,276 116,266 C122,260 126,269 120,280 C112,296 102,312 93,326 Z" fill="#ffffff" opacity="0.22"/>
      <path d="M90,320 C98,300 107,282 116,271" fill="none" stroke="#ffffff" stroke-width="1" stroke-linecap="round"/>
    </g>
    <!-- Lineless Cylindrical Planter Pot -->
    <path d="M68,322 C68,317 76,314 86,314 C96,314 104,317 104,322 L100,353 C99.5,358 93.5,361 86,361 C78.5,361 72.5,358 72,353 Z" fill="#BA68C8"/>
    <path d="M86,314 C96,314 104,317 104,322 L100,353 C99.5,358 93.5,361 86,361 Z" fill="#000000" opacity="0.32"/>
    <path d="M68,322 C68,327 76,330 86,330 C96,330 104,327 104,322 C104,317 96,314 86,314 C76,314 68,317 68,322 Z" fill="#BA68C8"/>
    <path d="M68,322 C68,327 76,330 86,330 C96,330 104,327 104,322 C104,317 96,314 86,314 C76,314 68,317 68,322 Z" fill="#ffffff" opacity="0.45"/>
    <ellipse cx="86" cy="322" rx="14" ry="5" fill="#37474f"/>
  </g>

  <!-- 4. LAB SCIENTIST CHARACTER (100% Lineless Storyset Amico Isometric 3/4 Craft!) -->
  <g id="Character">
    <!-- Tailored Slate Trousers & Shoes (visible beneath open left bench frame) -->
    <g id="legs">
      <path d="M138,296 L157,298 L154,358 L139,356 Z" fill="#37474f"/>
      <path d="M158,298 L180,296 L176,366 L158,364 Z" fill="#455a64"/>
      <path d="M168,297 L180,296 L176,366 L168,365 Z" fill="#37474f" opacity="0.45"/>
      <!-- Left shoe -->
      <path d="M137,354 C135,359 138,364 146,365 C154,366 161,363 161,359 C161,356 156,354 152,353 Z" fill="#263238"/>
      <!-- Right shoe -->
      <path d="M157,361 C156,367 161,372 170,373 C179,374 186,370 185,366 C184,363 178,361 174,360 Z" fill="#263238"/>
      <path d="M161,362 C166,362 175,363 180,366 C176,369 166,369 161,366 Z" fill="#455a64"/>
    </g>

    <!-- Upper Left Sleeve behind torso (hand reaches gracefully onto bench edge in foreground) -->
    <g id="armL">
      <path d="M144,187 C127,201 116,225 121,248 C125,263 137,270 151,271 L154,256 C144,255 139,249 138,239 C136,226 143,211 153,200 Z" fill="#e6e6e6"/>
      <path d="M144,187 C129,200 120,219 122,238 C127,224 136,210 149,199 Z" fill="#f5f5f5"/>
    </g>

    <!-- Torso, Scrubs & Organically Draped Lineless White Lab Coat -->
    <g id="torso">
      <!-- Inner Scrubs (#BA68C8 live-remappable accent with Fever in Bed opacity shading) -->
      <path d="M148,179 C160,174 179,175 191,184 L199,302 L139,302 Z" fill="#BA68C8"/>
      <path d="M168,177 C179,177 187,180 191,184 L199,302 L171,302 Z" fill="#000000" opacity="0.16"/>
      <!-- Soft V-neck scrub collar & drape shadow -->
      <path d="M159,177 L172,198 L185,180 L177,176 L171,189 L164,176 Z" fill="#000000" opacity="0.2"/>
      <path d="M152,216 C164,224 179,224 191,218 L192,226 C179,231 164,230 151,223 Z" fill="#000000" opacity="0.08"/>

      <!-- Left/Back Lab Coat Panel with graceful curved hem & natural waist taper -->
      <path d="M150,176 C137,182 129,202 127,240 C125,268 122,294 121,316 C133,323 148,324 160,320 C161,286 161,252 162,222 L156,185 Z" fill="#f0f0f0"/>
      <path d="M127,240 C125,268 122,294 121,316 C130,321 140,323 149,321 C148,296 147,270 146,248 Z" fill="#e6e6e6"/>
      <!-- Left Notched Lapel -->
      <path d="M150,176 L164,218 L152,226 L141,192 Z" fill="#fafafa"/>
      <path d="M152,226 L164,218 L159,238 Z" fill="#e0e0e0"/>

      <!-- Right/Front Lab Coat Panel (#fafafa lit plane + organic lapel & fold) -->
      <path d="M182,177 C197,183 207,202 208,240 C209,268 208,294 205,314 C194,320 180,321 170,317 C172,284 174,250 176,220 Z" fill="#fafafa"/>
      <path d="M194,189 C203,205 208,232 205,314 L189,318 C191,284 191,254 191,228 Z" fill="#f0f0f0"/>
      <!-- Soft cast shadow from coat edge onto scrubs -->
      <path d="M174,216 L176,220 L170,317 L166,315 Z" fill="#000000" opacity="0.08"/>
      <!-- Right Lapel -->
      <path d="M182,177 L174,216 L187,225 L195,191 Z" fill="#ffffff"/>
      <path d="M174,216 L187,225 L175,236 Z" fill="#e6e6e6"/>

      <!-- Pocket with clipped lab pens (#BA68C8 + #6666FF) & Bacterium-Blue ID Badge -->
      <path d="M134,264 L154,266 L153,286 C153,289 150,291 146,291 L136,289 C133,289 132,286 132,283 Z" fill="#e6e6e6"/>
      <rect x="145" y="256" width="2.4" height="10" rx="1.2" transform="rotate(6 146 261)" fill="#BA68C8"/>
      <rect x="149" y="257" width="2.4" height="9.5" rx="1.2" transform="rotate(10 150 261)" fill="#6666FF"/>
      <!-- ID Badge -->
      <rect x="181" y="231" width="14" height="10" rx="2.5" fill="#6666FF"/>
      <rect x="181" y="236" width="14" height="5" rx="1.5" fill="#473DCC"/>
      <rect x="183.5" y="233.5" width="4.5" height="4.5" rx="1" fill="#CCDDFF"/>
      <rect x="189.5" y="234.5" width="3.5" height="1.4" rx="0.7" fill="#CCDDFF"/>
      <rect x="189.5" y="237" width="2.8" height="1.2" rx="0.6" fill="#99BBFF"/>

      <!-- Graceful Lineless Neck (#ffa8a7 + #f28f8f chin shadow, exact Fever in Bed palette) -->
      <path d="M161,164 L177,165 L178,184 C174,191 165,191 159,184 Z" fill="#ffa8a7"/>
      <path d="M161,164 C164,173 172,176 178,172 L177,165 Z" fill="#f28f8f"/>
    </g>

    <!-- HEAD & EXPRESSIVE STORYSET AMICO FACE (100% Lineless, lush wavy Fever in Bed hair craft!) -->
    <g id="hairBack">
      <!-- Low lab bun with soft wavy curl tucked behind nape -->
      <path d="M140,147 C130,147 123,156 126,165 C129,173 140,175 147,169 C153,164 150,149 140,147 Z" fill="#263238"/>
      <path d="M134,167 C131,173 134,178 139,177 C137,174 138,170 140,168 Z" fill="#263238"/>
      <path d="M144,150 C141,154 140,161 143,166 C146,165 149,159 148,153 Z" fill="#BA68C8"/>
      <!-- Sculpted wavy Storyset crown & back volume (matching Fever in Bed path[5] organic contour) -->
      <path d="M170,110 C162,109 152,112 145,118 C138,124 134,134 136,144 C138,154 144,162 152,166 C160,170 172,168 181,162 C190,156 194,145 195,134 C196,125 192,117 185,113 C181,110.5 175,110.5 170,110 Z" fill="#263238"/>
    </g>

    <!-- Lineless 3/4 Head, Sculpted Ear & Graceful Chin Contour (#ffa8a7 + #f28f8f) -->
    <g id="face">
      <path d="M180,121 C187,124 192,134 191,148 C190,162 184,169 175,170 C167,171 159,166 155,157 C152,157 146,154 145,148 C144,143 149,139 154,141 C156,134 163,127 173,123 C176,122 178,121 180,121 Z" fill="#ffa8a7"/>
      <!-- Ear inner warmth -->
      <path d="M148.5,145.5 C150,143.5 153,144.8 153,148.8 C153,151 151,152 149.5,150.5 Z" fill="#f28f8f" opacity="0.65"/>
      <!-- Jawline soft blush shadow -->
      <path d="M157,159 C163,166 171,169 179,168 C173,171.5 162,169 157,159 Z" fill="#f28f8f"/>
    </g>

    <!-- Lush Swept Front Bangs, Sideburn & Editorial Sheen Wave -->
    <g id="hair">
      <path d="M150,143 C150,129 161,116 176,115 C185,114.5 194,121 193,132 C188,126 181,125 173,128 C166,131 160,138 155,145 Z" fill="#263238"/>
      <!-- Soft organic hair lock waving over temple -->
      <path d="M174,116 C181,112 190,113 193,120 C190,117 183,117 177,120 Z" fill="#263238"/>
      <!-- Soft sideburn framing ear -->
      <path d="M153,139 L153,148 C156.5,148 158.5,144.5 158.5,140.5 L158.5,134.5 Z" fill="#263238"/>
      <!-- Subtle curved editorial highlight wave (#37474f) -->
      <path d="M147,127 C155,117 169,113 182,117 C171,117 160,122 152,130 Z" fill="#37474f"/>
    </g>

    <!-- Rosy Cheek Blushes (exact Fever in Bed #f28f8f ovals) -->
    <g id="lCheek">
      <ellipse cx="168" cy="153" rx="4.4" ry="2.7" transform="rotate(-8 168 153)" fill="#f28f8f"/>
    </g>
    <g id="rCheek">
      <ellipse cx="188" cy="151" rx="3.9" ry="2.5" transform="rotate(6 188 151)" fill="#f28f8f"/>
    </g>

    <!-- Expressive Lineless 3/4 Eyes (#263238) -->
    <g id="lEye">
      <ellipse cx="171.2" cy="145.6" rx="1.9" ry="2.3" transform="rotate(-7 171.2 145.6)" fill="#263238"/>
    </g>
    <g id="rEye">
      <ellipse cx="185" cy="144.5" rx="1.8" ry="2.2" transform="rotate(5 185 144.5)" fill="#263238"/>
    </g>

    <!-- Confident Relaxed Storyset Brows (#263238) -->
    <g id="lBrow">
      <path d="M167,138.6 C169.3,137.1 172.2,137.2 174,138.2 C173.6,139.4 171.7,139.7 169.6,139.6 C168.3,139.6 167.3,139.2 167,138.6 Z" fill="#263238"/>
    </g>
    <g id="rBrow">
      <path d="M182.2,137.8 C184.1,136.9 186.6,137.2 188.2,138.3 C187.6,139.3 186,139.5 184.3,139.2 C183.1,139 182.2,138.5 182.2,137.8 Z" fill="#263238"/>
    </g>

    <!-- Signature Storyset Geometric Triangular Nose (#f28f8f + 0.14 underside shadow) -->
    <g id="nose">
      <polygon points="178.4,144.2 178.5,152.7 183.8,151.1" fill="#f28f8f"/>
      <path d="M181.3,148.8 C179.3,149.8 178.5,152.7 178.5,152.7 L183.8,151.1 Z" fill="#000000" opacity="0.14"/>
    </g>

    <!-- Warm Focused Smile (#b16668 + #f28f8f lower lip highlight) -->
    <g id="mouth">
      <path d="M172.6,157.5 C175.4,159.6 179.6,159.4 181.8,157.3 C181.6,160.3 178.8,161.9 176,161.5 C173.8,161.2 172.4,159.5 172.6,157.5 Z" fill="#b16668"/>
      <path d="M174.2,159.6 C176.2,160.6 178.8,160.4 180.3,159.2 C179.2,161 176.7,161.5 174.8,160.7 Z" fill="#f28f8f"/>
    </g>
  </g>

  <!-- 5. ISOMETRIC LAB WORKSTATION (True 30° Lineless Storyset Amico Furniture!) -->
  <g id="LabBench">
    <!-- Left Open Leg Frame (#455a64 / #37474f / #263238) -->
    <polygon points="140,292 149,297 149,356 140,351" fill="#37474f"/>
    <polygon points="149,297 156,293 156,352 149,356" fill="#263238"/>
    <polygon points="299,382 308,387 308,452 299,447" fill="#37474f"/>
    <polygon points="308,387 316,383 316,448 308,452" fill="#263238"/>
    <polygon points="384,334 392,339 392,398 384,393" fill="#37474f"/>
    <polygon points="392,339 399,335 399,394 392,398" fill="#263238"/>

    <!-- Under-Bench Isometric Cabinet Module (exact Fever in Bed Nightstand shading + overhang shadow!) -->
    <g id="BenchCabinet">
      <polygon points="222,334 308,384 308,434 222,384" fill="#BA68C8"/>
      <polygon points="222,334 308,384 308,434 222,384" fill="#000000" opacity="0.48"/>
      <polygon points="308,384 394,334 394,384 308,434" fill="#BA68C8"/>
      <polygon points="308,384 394,334 394,384 308,434" fill="#000000" opacity="0.34"/>
      <!-- Tabletop overhang contact shadow lip cast onto cabinet -->
      <polygon points="222,334 308,384 394,334 394,341 308,391 222,341" fill="#000000" opacity="0.16"/>
      <!-- Recessed Drawer Panels -->
      <polygon points="315,389 387,347 387,363 315,405" fill="#000000" opacity="0.18"/>
      <polygon points="315,410 387,368 387,384 315,426" fill="#000000" opacity="0.18"/>
      <!-- Sleek Isometric Drawer Handles (#37474f) -->
      <polygon points="342,379 360,369 360,372 342,382" fill="#37474f"/>
      <polygon points="342,400 360,390 360,393 342,403" fill="#37474f"/>
      <!-- Under-apron rail connecting left legs -->
      <polygon points="146,294 222,338 222,350 146,306" fill="#e0e0e0"/>
    </g>

    <!-- 30° Isometric Tabletop Slab (silky studio-lit gradient + stepped edge thickness) -->
    <path d="M220,224 C223,222.3 227,222.3 230,224 L401,323 C404,324.7 404,327.3 401,329 L314,379 C311,380.7 307,380.7 304,379 L133,280 C130,278.3 130,275.7 133,274 Z" fill="url(#elisaTableGrad)"/>
    <!-- Crisp bright bevel highlight along front isometric edges -->
    <path d="M134,279 L304,377 C307,378.7 311,378.7 314,377 L400,327.5" fill="none" stroke="#ffffff" stroke-width="1.2" opacity="0.9"/>
    <!-- Left-front tabletop edge thickness -->
    <path d="M131,277 L304,377 C307,378.7 310,378.7 310,378.7 L310,390 C310,390 307,390 304,388.3 L133,289.3 C131.5,288.4 131,287 131,285 Z" fill="#e6e6e6"/>
    <!-- Right-front tabletop edge thickness -->
    <path d="M310,378.7 C310,378.7 312,378.7 314,377.5 L401,327.5 C402.5,326.6 403,325.5 403,324 L403,335 C403,336.5 402.5,337.6 401,338.5 L314,388.5 C312,389.7 310,390 310,390 Z" fill="#d8dee6"/>

    <!-- Isometric Serum Vial Rack (Left Bench — Fever in Bed pill-bottle glass craft) -->
    <g id="SerumRack">
      <polygon points="154,274 185,256 205,268 174,286" fill="#e6e6e6"/>
      <polygon points="157,269 184,253 200,262 173,278" fill="#BA68C8"/>
      <polygon points="157,269 184,253 200,262 173,278" fill="#ffffff" opacity="0.35"/>
      <polygon points="157,269 173,278 173,286 157,277" fill="#BA68C8"/>
      <polygon points="157,269 173,278 173,286 157,277" fill="#000000" opacity="0.45"/>
      <polygon points="173,278 200,262 200,270 173,286" fill="#BA68C8"/>
      <polygon points="173,278 200,262 200,270 173,286" fill="#000000" opacity="0.28"/>
      <!-- Vial 1 (Patient Serum — #BA68C8) -->
      <rect x="167" y="236" width="9" height="30" rx="4.5" fill="#f0f0f0"/>
      <rect x="168.4" y="250" width="6.2" height="14.5" rx="3" fill="#BA68C8"/>
      <rect x="168.4" y="239" width="2" height="23" rx="1" fill="#ffffff" opacity="0.72"/>
      <rect x="166" y="231" width="11" height="6" rx="2.5" fill="#37474f"/>
      <!-- Vial 2 (Antigen Buffer — #6666FF) -->
      <rect x="180" y="229" width="9" height="30" rx="4.5" fill="#f0f0f0"/>
      <rect x="181.4" y="242" width="6.2" height="15.5" rx="3" fill="#6666FF"/>
      <rect x="181.4" y="232" width="2" height="23" rx="1" fill="#ffffff" opacity="0.72"/>
      <rect x="179" y="224" width="11" height="6" rx="2.5" fill="#473DCC"/>
    </g>

    <!-- Isometric 96-Well ELISA Microplate (Center Bench) -->
    <g id="Microplate">
      <polygon points="209,300 258,272 307,300 258,328" fill="#e0e0e0"/>
      <polygon points="211,294 258,321 258,329 211,302" fill="#BA68C8"/>
      <polygon points="211,294 258,321 258,329 211,302" fill="#000000" opacity="0.46"/>
      <polygon points="258,321 305,294 305,302 258,329" fill="#BA68C8"/>
      <polygon points="258,321 305,294 305,302 258,329" fill="#000000" opacity="0.28"/>
      <polygon points="211,294 258,267 305,294 258,321" fill="#ffffff"/>
      <polygon points="217,294 258,270.5 299,294 258,317.5" fill="#f5f5f5"/>

      <!-- Negative / Antigen-Coated Wells -->
      <ellipse cx="232" cy="294" rx="5.2" ry="3" fill="#e0e0e0"/>
      <ellipse cx="245" cy="286.5" rx="5.2" ry="3" fill="#CCDDFF"/>
      <ellipse cx="258" cy="279" rx="5.2" ry="3" fill="#e0e0e0"/>
      <ellipse cx="245" cy="301.5" rx="5.2" ry="3" fill="#e0e0e0"/>
      <ellipse cx="271" cy="286.5" rx="5.2" ry="3" fill="#CCDDFF"/>
      <ellipse cx="284" cy="294" rx="5.2" ry="3" fill="#e0e0e0"/>
      <ellipse cx="271" cy="301.5" rx="5.2" ry="3" fill="#CCDDFF"/>
      <ellipse cx="258" cy="309" rx="5.2" ry="3" fill="#e0e0e0"/>

      <!-- Positive Antibody Wells + Luminous Focal Halo Ring -->
      <g id="wellGlow">
        <ellipse cx="258" cy="294" rx="9.5" ry="5.5" fill="none" stroke="#BA68C8" stroke-width="1.3" opacity="0.45"/>
        <ellipse cx="258" cy="294" rx="6.3" ry="3.7" fill="url(#elisaWellGlowGrad)"/>
        <ellipse cx="257" cy="293.2" rx="2.5" ry="1.3" fill="#ffa8a7"/>
        <ellipse cx="245" cy="294" rx="5.4" ry="3.1" fill="#6666FF"/>
        <ellipse cx="244.4" cy="293.4" rx="2" ry="1" fill="#CCDDFF"/>
        <ellipse cx="271" cy="294" rx="5.4" ry="3.1" fill="#BA68C8"/>
        <ellipse cx="270.4" cy="293.4" rx="2" ry="1" fill="#ffa8a7"/>
      </g>
    </g>

    <!-- Isometric ELISA Plate Reader / Spectrophotometer (Right Bench, lineless!) -->
    <g id="PlateReader">
      <polygon points="300,322 344,297 385,321 341,346" fill="#e0e0e0"/>
      <polygon points="304,284 342,306 342,340 304,318" fill="#f0f0f0"/>
      <polygon points="342,306 380,284 380,318 342,340" fill="#e0e0e0"/>
      <!-- Top bevelled hood (#BA68C8 with white/black Amico opacity planes) -->
      <polygon points="304,284 342,262 380,284 342,306" fill="#BA68C8"/>
      <polygon points="304,284 342,262 380,284 342,306" fill="#ffffff" opacity="0.38"/>
      <polygon points="304,284 342,306 342,312 304,290" fill="#BA68C8"/>
      <polygon points="304,284 342,306 342,312 304,290" fill="#000000" opacity="0.24"/>
      <polygon points="342,306 380,284 380,290 342,312" fill="#BA68C8"/>
      <polygon points="342,306 380,284 380,290 342,312" fill="#000000" opacity="0.42"/>
      <!-- Recessed Isometric Display Screen (#263238 + subtle glass reflection) -->
      <polygon points="309,296 337,312 337,329 309,313" fill="#263238"/>
      <polygon points="309,296 326,305.8 318,318 309,313" fill="#ffffff" opacity="0.09"/>
      <!-- Assay Control Bars + Subtle Absorbance Curve -->
      <polygon points="313,311 318,314 318,317 313,314" fill="#455a64"/>
      <polygon points="320,310 325,313 325,321 320,318" fill="#6666FF"/>
      <g id="meterBar">
        <polygon points="327,304 333,307.5 333,325 327,321.5" fill="url(#elisaMeterGrad)"/>
        <polygon points="327,304 329.5,305.5 329.5,323 327,321.5" fill="#ffffff" opacity="0.38"/>
      </g>
      <polygon points="350,322 373,309 373,315 350,328" fill="#37474f"/>
      <circle cx="313" cy="321.5" r="1.8" fill="#6666FF"/>
      <circle cx="319" cy="325" r="1.8" fill="#ffa8a7"/>
    </g>
  </g>

  <!-- 6. FOREGROUND HANDS, PIPETTE ARM & SERUM DROPLET (Reaches cleanly OVER isometric tabletop!) -->
  <!-- Relaxed left nitrile-gloved hand resting naturally on the left bench corner -->
  <g id="LeftHand">
    <path d="M148,266 C155,263 163,266 165,271 C166.5,275 161,279 154,278 C148,277.5 145,272 148,266 Z" fill="#CCDDFF"/>
    <path d="M147,273 C152,277 159,278 164,273 C162,278 156,280 151,278 C148,277 146,275 147,273 Z" fill="#99BBFF"/>
  </g>

  <g id="PipetteArm">
    <!-- Flowing lineless white lab coat right sleeve reaching gracefully across bench -->
    <path d="M188,191 C205,200 223,219 242,235 L230,251 C211,237 195,221 182,206 Z" fill="#fafafa"/>
    <path d="M182,206 C195,221 211,237 230,251 L235,244 C216,231 200,216 187,201 Z" fill="#e6e6e6"/>
    <!-- Sculpted two-tone nitrile gloved right hand with thumb poised on pipette plunger -->
    <path d="M234,236 C241,231 251,233 255,240 C257,246 252,254 244,254 C237,254 231,249 232,242 Z" fill="#CCDDFF"/>
    <path d="M233,246 C238,251 247,252 253,247 C251,254 244,256 237,253 C234,251 232,249 233,246 Z" fill="#99BBFF"/>
    <!-- Precision Lineless Micropipette positioned directly over positive center well (258, 294) -->
    <g transform="translate(259 244) rotate(8)">
      <!-- Plunger button (#BA68C8) -->
      <rect x="-3.5" y="-29" width="7" height="9" rx="3" fill="#BA68C8"/>
      <rect x="0" y="-29" width="3.5" height="9" rx="1.8" fill="#000000" opacity="0.22"/>
      <!-- Ergonomic Slate Grip (#455a64 / #263238) -->
      <path d="M-5.2,-20 C-5.2,-21.5 5.2,-21.5 5.2,-20 L3.8,11 L-3.8,11 Z" fill="#37474f"/>
      <path d="M0,-21 L5.2,-20 L3.8,11 L0,11 Z" fill="#263238"/>
      <!-- Digital Volume Window (#6666FF / #CCDDFF) -->
      <rect x="-2.2" y="-14" width="4.4" height="12" rx="2" fill="#6666FF"/>
      <rect x="-1.2" y="-12" width="1.6" height="8" rx="0.8" fill="#CCDDFF"/>
      <!-- Translucent Pipette Tip with Patient Serum Aliquot -->
      <path d="M-3.2,11 L3.2,11 L1.1,34 L-1.1,34 Z" fill="#e6e6e6"/>
      <path d="M-1.9,20 L1.9,20 L0.9,33 L-0.9,33 Z" fill="#BA68C8"/>
      <path d="M-1.9,20 L0,20 L0,33 L-0.9,33 Z" fill="#ffffff" opacity="0.34"/>
    </g>
    <!-- Foreground gloved fingers & thumb wrapping naturally around pipette grip -->
    <path d="M250,224 C254,220 261,221 261,226 C261,229 255,231 250,229 Z" fill="#CCDDFF"/>
    <rect x="249" y="236" width="11.5" height="4.2" rx="2.1" transform="rotate(8 254 238)" fill="#CCDDFF"/>
    <rect x="248.5" y="241.5" width="11" height="4" rx="2" transform="rotate(8 254 243)" fill="#99BBFF"/>
    <rect x="248" y="246.5" width="9.8" height="3.8" rx="1.9" transform="rotate(8 253 248)" fill="#99BBFF"/>
  </g>

  <g id="SerumDrop">
    <path d="M255,277 C257,280.5 258.5,282.5 258.5,284.5 A3.5,3.5 0 0 1 251.5,284.5 C251.5,282.5 253,280.5 255,277 Z" fill="#BA68C8"/>
    <ellipse cx="254" cy="284" rx="1" ry="1.6" fill="#ffa8a7"/>
  </g>

  <!-- 7. SILKY TRANSLUCENT ZOOM BEAM CONNECTING POSITIVE WELL TO MOLECULAR LENS -->
  <g id="ZoomBeam">
    <path d="M258,292 L272,184 L416,204 L263,296 Z" fill="url(#elisaConeGrad)"/>
    <line x1="258" y1="292" x2="273" y2="184" stroke="#BA68C8" stroke-width="1.2" opacity="0.32"/>
    <line x1="263" y1="295" x2="414" y2="202" stroke="#99BBFF" stroke-width="1.2" opacity="0.45"/>
  </g>

  <!-- 8. MAGNIFIED MOLECULAR ELISA LENS (100% Lineless Single-Cell Bacterium Two-Tone Craft!) -->
  <g id="Magnifier">
    <!-- Soft Ambient Halo Shadow -->
    <circle cx="358" cy="139" r="99" fill="#e0e0e0" opacity="0.52"/>
    <!-- Bacterium-style 45° Diagonal Two-Tone Circular Optical Bezel (#CCDDFF upper-left / #99BBFF lower-right) -->
    <g transform="translate(354 134) rotate(-45)">
      <circle cx="0" cy="0" r="98" fill="#CCDDFF"/>
      <circle cx="0" cy="0" r="98" fill="#99BBFF" clip-path="url(#elisaLensLowerHalf)"/>
      <circle cx="0" cy="0" r="90" fill="#ffffff"/>
    </g>

    <!-- Clipped Molecular Assay Well Chamber -->
    <g id="lensChamber" clip-path="url(#elisaLensClip)">
      <!-- Clean Luminous Assay Buffer Fluid -->
      <rect x="260" y="40" width="188" height="188" fill="url(#elisaFluidGrad)"/>
      <!-- Subtle Fluid Meniscus Wave -->
      <path d="M260,82 Q308,74 354,82 T448,82 L448,228 L260,228 Z" fill="#E8EFFF" opacity="0.55"/>

      <!-- Positive Fluorescence / Colorimetric Signal Bloom + Docking Ripple -->
      <g id="enzymeGlow">
        <circle cx="354" cy="124" r="90" fill="url(#elisaSignalGrad)"/>
        <circle cx="354" cy="108" r="32" fill="none" stroke="#ffffff" stroke-width="2.2" opacity="0.65"/>
        <circle cx="354" cy="108" r="48" fill="none" stroke="#ffa8a7" stroke-width="2.4" opacity="0.48"/>
        <circle cx="354" cy="108" r="68" fill="none" stroke="#BA68C8" stroke-width="1.6" opacity="0.28"/>
      </g>

      <!-- Curved Coated Microplate Well Substrate -->
      <path d="M260,192 Q354,210 448,192 L448,230 L260,230 Z" fill="#DCE6FF"/>
      <path d="M260,198 Q354,215 448,198 L448,230 L260,230 Z" fill="#CCDDFF"/>

      <!-- 3 COATED PATHOGEN ANTIGENS (Authentic Miniature Single-Cell Bacterium 45° Two-Tone Capsules + Flagella!) -->
      <!-- Left Antigen -->
      <g id="antigenL" transform="translate(306 184)">
        <rect x="-4.5" y="4" width="9" height="15" rx="4.5" fill="#99BBFF"/>
        <!-- Subtle miniature Bacterium S-curve flagellum -->
        <path d="M-14,8 C-21,12 -25,9 -28,14" fill="none" stroke="#4B5BE4" stroke-width="3.2" stroke-linecap="round"/>
        <rect x="-21" y="-11" width="11" height="5" rx="2.5" transform="rotate(32 -15 -8)" fill="#99BBFF"/>
        <rect x="10" y="-11" width="11" height="5" rx="2.5" transform="rotate(-32 15 -8)" fill="#6B77E8"/>
        <rect x="-3" y="-20" width="6" height="11" rx="3" fill="#99BBFF"/>
        <g transform="rotate(-32)">
          <rect x="-16" y="-10" width="32" height="20" rx="10" fill="#6666FF"/>
          <rect x="-20" y="0" width="40" height="14" fill="#473DCC" clip-path="url(#elisaAntigenClip)"/>
          <rect x="-16" y="-10" width="32" height="20" rx="10" fill="none" stroke="#CCDDFF" stroke-width="3.6"/>
          <rect x="-16" y="-10" width="32" height="20" rx="10" fill="none" stroke="#99BBFF" stroke-width="3.6" clip-path="url(#elisaAntigenLower)"/>
        </g>
        <circle cx="-4.5" cy="-1.8" r="2.8" fill="#17174D"/>
        <circle cx="5.2" cy="2" r="2.1" fill="#342CA7"/>
      </g>

      <!-- Center Target Antigen (Primary Indirect ELISA Sandwich Site) -->
      <g id="antigenC" transform="translate(354 190)">
        <rect x="-5" y="4" width="10" height="16" rx="5" fill="#99BBFF"/>
        <rect x="-22" y="-11" width="12" height="5.2" rx="2.6" transform="rotate(32 -16 -8)" fill="#99BBFF"/>
        <rect x="10" y="-11" width="12" height="5.2" rx="2.6" transform="rotate(-32 16 -8)" fill="#6B77E8"/>
        <rect x="-3.2" y="-21" width="6.4" height="12" rx="3.2" fill="#99BBFF"/>
        <g transform="rotate(-28)">
          <rect x="-16" y="-10" width="32" height="20" rx="10" fill="#6666FF"/>
          <rect x="-20" y="0" width="40" height="14" fill="#473DCC" clip-path="url(#elisaAntigenClip)"/>
          <rect x="-16" y="-10" width="32" height="20" rx="10" fill="none" stroke="#CCDDFF" stroke-width="3.8"/>
          <rect x="-16" y="-10" width="32" height="20" rx="10" fill="none" stroke="#99BBFF" stroke-width="3.8" clip-path="url(#elisaAntigenLower)"/>
        </g>
        <circle cx="-4.8" cy="-1.6" r="3" fill="#17174D"/>
        <circle cx="5.5" cy="2.2" r="2.3" fill="#342CA7"/>
      </g>

      <!-- Right Antigen (Unbound control showing specificity) -->
      <g id="antigenR" transform="translate(402 184)">
        <rect x="-4.5" y="4" width="9" height="15" rx="4.5" fill="#99BBFF"/>
        <path d="M14,8 C21,12 25,9 28,14" fill="none" stroke="#4B5BE4" stroke-width="3.2" stroke-linecap="round"/>
        <rect x="-21" y="-11" width="11" height="5" rx="2.5" transform="rotate(32 -15 -8)" fill="#99BBFF"/>
        <rect x="10" y="-11" width="11" height="5" rx="2.5" transform="rotate(-32 15 -8)" fill="#6B77E8"/>
        <rect x="-3" y="-20" width="6" height="11" rx="3" fill="#99BBFF"/>
        <g transform="rotate(-32)">
          <rect x="-16" y="-10" width="32" height="20" rx="10" fill="#6666FF"/>
          <rect x="-20" y="0" width="40" height="14" fill="#473DCC" clip-path="url(#elisaAntigenClip)"/>
          <rect x="-16" y="-10" width="32" height="20" rx="10" fill="none" stroke="#CCDDFF" stroke-width="3.6"/>
          <rect x="-16" y="-10" width="32" height="20" rx="10" fill="none" stroke="#99BBFF" stroke-width="3.6" clip-path="url(#elisaAntigenLower)"/>
        </g>
        <circle cx="-4.5" cy="-1.8" r="2.8" fill="#17174D"/>
        <circle cx="5.2" cy="2" r="2.1" fill="#342CA7"/>
      </g>

      <!-- PATIENT Y-SHAPED IgG ANTIBODIES (Lineless #BA68C8 Two-Tone Cel + Curved Lock-and-Key Fab Cups!) -->
      <!-- Left Patient Antibody locking onto Left Antigen -->
      <g id="antibodyL" transform="translate(306 151)">
        <path d="M0,-16 L0,2 M0,2 L-12,14 M0,2 L12,14" fill="none" stroke="#BA68C8" stroke-width="7.2" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M-1.2,-15.5 L-1.2,1.5 L-12.5,12.8" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" opacity="0.34"/>
        <path d="M1.6,-15 L1.6,2.2 L12.4,13.2" fill="none" stroke="#000000" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" opacity="0.18"/>
        <!-- Curved Fab lock-and-key binding cups -->
        <path d="M-15.5,12.5 A4.5,4.5 0 0 1 -9.5,18.5" fill="none" stroke="#BA68C8" stroke-width="3.6" stroke-linecap="round"/>
        <path d="M15.5,12.5 A4.5,4.5 0 0 0 9.5,18.5" fill="none" stroke="#BA68C8" stroke-width="3.6" stroke-linecap="round"/>
        <path d="M-6,12 L-13,19" fill="none" stroke="#BA68C8" stroke-width="3.6" stroke-linecap="round"/>
        <path d="M-6,12 L-13,19" fill="none" stroke="#ffffff" stroke-width="3.6" stroke-linecap="round" opacity="0.28"/>
        <path d="M6,12 L13,19" fill="none" stroke="#BA68C8" stroke-width="3.6" stroke-linecap="round"/>
        <path d="M6,12 L13,19" fill="none" stroke="#000000" stroke-width="3.6" stroke-linecap="round" opacity="0.16"/>
      </g>

      <!-- Center Patient Antibody locking onto Center Antigen -->
      <g id="antibodyC" transform="translate(354 155)">
        <path d="M0,-17 L0,2 M0,2 L-13,15 M0,2 L13,15" fill="none" stroke="#BA68C8" stroke-width="7.8" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M-1.3,-16.5 L-1.3,1.4 L-13.4,13.6" fill="none" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" opacity="0.35"/>
        <path d="M1.7,-16 L1.7,2.4 L13.4,14.2" fill="none" stroke="#000000" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" opacity="0.18"/>
        <path d="M-16.5,13.5 A4.8,4.8 0 0 1 -10,20" fill="none" stroke="#BA68C8" stroke-width="3.8" stroke-linecap="round"/>
        <path d="M16.5,13.5 A4.8,4.8 0 0 0 10,20" fill="none" stroke="#BA68C8" stroke-width="3.8" stroke-linecap="round"/>
        <path d="M-6.5,13 L-14,20.5" fill="none" stroke="#BA68C8" stroke-width="3.8" stroke-linecap="round"/>
        <path d="M-6.5,13 L-14,20.5" fill="none" stroke="#ffffff" stroke-width="3.8" stroke-linecap="round" opacity="0.28"/>
        <path d="M6.5,13 L14,20.5" fill="none" stroke="#BA68C8" stroke-width="3.8" stroke-linecap="round"/>
        <path d="M6.5,13 L14,20.5" fill="none" stroke="#000000" stroke-width="3.8" stroke-linecap="round" opacity="0.16"/>
      </g>

      <!-- Non-Matching Decoy Antibody (flat squared incompatible tips drifting away -> lock-and-key specificity!) -->
      <g id="antibodyDecoy" transform="translate(408 122) rotate(22)">
        <path d="M0,-12 L0,1 M0,1 L-9.5,10.5 M0,1 L9.5,10.5" fill="none" stroke="#d8dee6" stroke-width="5.6" stroke-linecap="square" stroke-linejoin="round"/>
        <path d="M-1,-11.5 L-1,0.5 L-9.5,9.5" fill="none" stroke="#f5f5f5" stroke-width="2" stroke-linecap="square" stroke-linejoin="round"/>
        <!-- Flat incompatible bar caps -->
        <rect x="-13" y="8" width="6.5" height="3.2" rx="0.6" transform="rotate(-45 -9.5 10.5)" fill="#cbd5e1"/>
        <rect x="6.5" y="8" width="6.5" height="3.2" rx="0.6" transform="rotate(45 9.5 10.5)" fill="#cbd5e1"/>
      </g>

      <!-- FLUORESCENT / ENZYME-TAGGED REPORTER ANTIBODY (Lineless Bacterium #6B77E8/#473DCC + Coral Beacon!) -->
      <g id="reporterAb" transform="translate(354 111)">
        <path d="M0,-14 L0,2 M0,2 L-11,13.5 M0,2 L11,13.5" fill="none" stroke="#6B77E8" stroke-width="6.8" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M-1.2,-13.5 L-1.2,1.5 L-11.4,12.2" fill="none" stroke="#CCDDFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M1.4,-13 L1.4,2.4 L11.4,12.8" fill="none" stroke="#473DCC" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
        <!-- Luminous Coral-Rose Fluorescent Reporter Orb -->
        <circle cx="0" cy="-21" r="15" fill="#ffa8a7" opacity="0.32"/>
        <circle cx="0" cy="-21" r="11" fill="url(#elisaBeaconGrad)"/>
        <path d="M0,-26.8 L1.8,-22.8 L5.8,-21 L1.8,-19.2 L0,-15.2 L-1.8,-19.2 L-5.8,-21 L-1.8,-22.8 Z" fill="#ffffff"/>
      </g>

      <!-- Bioluminescent Signal Sparkles -->
      <g id="enzymeSpark1" transform="translate(318 82)">
        <path d="M0,-7.5 L2,-2 L7.5,0 L2,2 L0,7.5 L-2,2 L-7.5,0 L-2,-2 Z" fill="#ffa8a7"/>
        <circle cx="0" cy="0" r="2" fill="#ffffff"/>
      </g>
      <g id="enzymeSpark2" transform="translate(388 86)">
        <path d="M0,-6 L1.6,-1.6 L6,0 L1.6,1.6 L0,6 L-1.6,1.6 L-6,0 L-1.6,-1.6 Z" fill="#BA68C8"/>
        <circle cx="0" cy="0" r="1.6" fill="#ffffff"/>
      </g>

      <!-- Subtle Diagonal Optical Glass Sheen & Specular Arc -->
      <path d="M266,112 L364,44 L394,44 L266,144 Z" fill="url(#elisaGlassSheen)"/>
      <path d="M286,80 A80,80 0 0 1 344,53" fill="none" stroke="#ffffff" stroke-width="5.5" stroke-linecap="round" opacity="0.78"/>
      <circle cx="277" cy="92" r="3.2" fill="#ffffff" opacity="0.78"/>
    </g>
  </g>
</svg>`;

const parsed = parseSvgToScene(ANTIBODY_DETECTION_SVG);

export const antibodyDetectionScene: SceneNode = parsed.scene!;

export const antibodyDetectionRig: Rig = {
  title: 'Antibody Detection Lab (ELISA)',
  description:
    'Lineless Storyset Amico Isometric × Single-Cell Bacterium animated illustration explaining how labs detect antibodies using an indirect ELISA fluorescence assay.',
  baseAccentColor: '#BA68C8',
  secondaryAccentColor: '#6666FF',
  faceViewBox: '124 102 88 88',
  intensityMode: 'motion',

  parts: {
    scientist: 'Character',
    head: [
      'Character/hairBack',
      'Character/face',
      'Character/hair',
      'Character/lCheek',
      'Character/rCheek',
      'Character/lEye',
      'Character/rEye',
      'Character/lBrow',
      'Character/rBrow',
      'Character/nose',
      'Character/mouth',
    ],
    lEye: 'Character/lEye',
    rEye: 'Character/rEye',
    lBrow: 'Character/lBrow',
    rBrow: 'Character/rBrow',
    pipetteArm: 'PipetteArm',
    serumDrop: 'SerumDrop',
    wellGlow: 'LabBench/Microplate/wellGlow',
    meterBar: 'LabBench/PlateReader/meterBar',
    plants: 'Plants/plantLeaves',
    ambient1: 'AmbientMicrobe1',
    ambient2: 'AmbientMicrobe2',
    magnifier: 'Magnifier',
    antigenL: 'Magnifier/lensChamber/antigenL',
    antigenC: 'Magnifier/lensChamber/antigenC',
    antigenR: 'Magnifier/lensChamber/antigenR',
    antibodyL: 'Magnifier/lensChamber/antibodyL',
    antibodyC: 'Magnifier/lensChamber/antibodyC',
    antibodyDecoy: 'Magnifier/lensChamber/antibodyDecoy',
    reporterAb: 'Magnifier/lensChamber/reporterAb',
    enzymeGlow: 'Magnifier/lensChamber/enzymeGlow',
    enzymeSpark1: 'Magnifier/lensChamber/enzymeSpark1',
    enzymeSpark2: 'Magnifier/lensChamber/enzymeSpark2',
  },

  animations: [
    // Scientist gentle breathing & attentive Storyset head nod
    {
      target: 'scientist',
      preset: 'breathe',
      amp: 0.007,
      y: -1.0,
      origin: [164, 320],
      dur: 3.8,
      ease: 'breathing',
    },
    {
      target: 'head',
      preset: 'nod',
      amp: 1.9,
      y: 1.0,
      origin: [169, 174],
      dur: 5.2,
      ease: 'organic',
    },
    { target: 'lEye', preset: 'blink', dur: 4.6, at: [0.89, 0.94] },
    { target: 'rEye', preset: 'blink', dur: 4.6, at: [0.89, 0.94] },
    { target: 'lBrow', preset: 'float', amp: 0.5, dur: 3.8, ease: 'sine' },
    { target: 'rBrow', preset: 'float', amp: 0.5, dur: 3.8, delay: 0.2, ease: 'sine' },

    // Precision micropipette dip & synchronized serum droplet falling directly into center ELISA well (4.8s cycle)
    {
      target: 'pipetteArm',
      preset: 'sway',
      amp: 2.0,
      origin: [188, 198],
      dur: 4.8,
      ease: 'pendulum',
    },
    {
      target: 'serumDrop',
      preset: 'custom',
      dur: 4.8,
      ease: 'sine',
      origin: [255, 282],
      frames: {
        '0%': 'transform:translate(0px,-2px) scale(0.45);opacity:0',
        '10%': 'transform:translate(0px,0px) scale(1);opacity:1',
        '24%': 'transform:translate(2px,10px) scale(0.92);opacity:0.95',
        '32%': 'transform:translate(3px,13px) scale(0.38);opacity:0',
        '100%': 'transform:translate(0px,-2px) scale(0.45);opacity:0',
      },
    },

    // Potted Fever-in-Bed plant gentle sway + floating ambient microbes
    {
      target: 'plants',
      preset: 'sway',
      amp: 2.0,
      origin: [86, 324],
      dur: 6.0,
      ease: 'pendulum',
    },
    {
      target: 'ambient1',
      preset: 'float',
      amp: 3.2,
      dur: 5.8,
      ease: 'sine',
    },
    {
      target: 'ambient2',
      preset: 'float',
      amp: 2.8,
      dur: 6.4,
      delay: 0.8,
      ease: 'sine',
    },

    // Magnified Molecular ELISA Lens floating smoothly
    {
      target: 'magnifier',
      preset: 'float',
      amp: 2.2,
      dur: 5.4,
      ease: 'sine',
    },

    // 3 Coated Two-Tone Bacterium Antigens gently bobbing on the well floor
    {
      target: 'antigenL',
      preset: 'sway',
      amp: 2.2,
      origin: [306, 198],
      dur: 4.4,
      ease: 'pendulum',
    },
    {
      target: 'antigenC',
      preset: 'sway',
      amp: 1.9,
      origin: [354, 204],
      dur: 4.8,
      delay: 0.4,
      ease: 'pendulum',
    },
    {
      target: 'antigenR',
      preset: 'sway',
      amp: 2.3,
      origin: [402, 198],
      dur: 4.6,
      delay: 0.8,
      ease: 'pendulum',
    },

    // Step 1-2: Patient Y-Antibodies glide down & lock snugly onto matching antigens (4.8s cycle)
    {
      target: 'antibodyL',
      preset: 'custom',
      dur: 4.8,
      ease: 'sine',
      origin: [306, 151],
      frames: {
        '0%': 'transform:translate(-5px,-18px) rotate(-7deg)',
        '30%': 'transform:translate(0px,1px) rotate(0deg)',
        '76%': 'transform:translate(0px,0px) rotate(0deg)',
        '100%': 'transform:translate(-5px,-18px) rotate(-7deg)',
      },
    },
    {
      target: 'antibodyC',
      preset: 'custom',
      dur: 4.8,
      ease: 'sine',
      origin: [354, 155],
      frames: {
        '0%': 'transform:translate(3px,-16px) rotate(6deg)',
        '28%': 'transform:translate(0px,1px) rotate(0deg)',
        '78%': 'transform:translate(0px,0px) rotate(0deg)',
        '100%': 'transform:translate(3px,-16px) rotate(6deg)',
      },
    },

    // Specificity cue: non-matching decoy antibody drifts away without binding
    {
      target: 'antibodyDecoy',
      preset: 'custom',
      dur: 5.4,
      ease: 'sine',
      origin: [408, 122],
      frames: {
        '0%': 'transform:translate(-7px,-6px) rotate(-6deg);opacity:0.65',
        '50%': 'transform:translate(9px,7px) rotate(11deg);opacity:0.92',
        '100%': 'transform:translate(-7px,-6px) rotate(-6deg);opacity:0.65',
      },
    },

    // Step 3: Fluorescent Reporter Antibody binds captured patient antibody -> triggers luminous bloom!
    {
      target: 'reporterAb',
      preset: 'custom',
      dur: 4.8,
      ease: 'sine',
      origin: [354, 111],
      frames: {
        '0%': 'transform:translate(0px,-21px) rotate(-4deg);opacity:0.74',
        '36%': 'transform:translate(0px,-13px) rotate(-1.5deg);opacity:0.92',
        '54%': 'transform:translate(0px,3px) rotate(0deg);opacity:1',
        '80%': 'transform:translate(0px,2px) rotate(0deg);opacity:1',
        '100%': 'transform:translate(0px,-21px) rotate(-4deg);opacity:0.74',
      },
    },

    // Bioluminescent Signal Glow & Sparkles synced with reporter docking
    {
      target: 'enzymeGlow',
      preset: 'custom',
      dur: 4.8,
      ease: 'sine',
      origin: [354, 126],
      frames: {
        '0%': 'opacity:0.08;transform:scale(0.86)',
        '44%': 'opacity:0.16;transform:scale(0.92)',
        '62%': 'opacity:1;transform:scale(1.03)',
        '82%': 'opacity:0.94;transform:scale(1)',
        '100%': 'opacity:0.08;transform:scale(0.86)',
      },
    },
    {
      target: 'enzymeSpark1',
      preset: 'sparkle',
      amp: 0.16,
      rot: 18,
      y: -3,
      origin: [318, 82],
      dur: 3.2,
    },
    {
      target: 'enzymeSpark2',
      preset: 'sparkle',
      amp: 0.15,
      rot: -16,
      y: -2.5,
      origin: [388, 86],
      dur: 3.6,
      delay: 0.45,
    },

    // Benchtop Positive Wells + Isometric Plate Reader Absorbance Bar pulsing in sync
    {
      target: 'wellGlow',
      preset: 'pulse',
      amp: 0.04,
      opacity: 0.68,
      origin: [258, 294],
      dur: 4.8,
      ease: 'sine',
    },
    {
      target: 'meterBar',
      preset: 'custom',
      dur: 4.8,
      ease: 'sine',
      origin: [330, 323],
      frames: {
        '0%': 'transform:scale(1, 0.32)',
        '46%': 'transform:scale(1, 0.4)',
        '64%': 'transform:scale(1, 1)',
        '82%': 'transform:scale(1, 0.96)',
        '100%': 'transform:scale(1, 0.32)',
      },
    },
  ],
};
