import { useId } from "react";

import type { HomepageUniverseState } from "@/lib/research-dashboard/home-presentation";

export function ResearchUniverse({ state, title = "Research Universe" }: { state: HomepageUniverseState; title?: string }) {
  const instanceId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const titleId = `${instanceId}-research-universe-title`;
  const captionId = `${instanceId}-research-universe-caption`;
  const ambientGradientId = `${instanceId}-research-universe-ambient-gradient`;
  const focusGradientId = `${instanceId}-research-universe-focus-gradient`;

  return (
    <figure
      data-research-universe
      data-observation-state={state.observation}
      data-consistency-state={state.consistency}
      data-distribution-state={state.distribution}
      data-evidence-state={state.evidence}
      data-context-state={state.context}
      data-focus-state={state.focus}
      aria-labelledby={titleId}
      aria-describedby={captionId}
      className="research-universe"
    >
      <span id={titleId} className="sr-only">{title}</span>
      <svg aria-hidden="true" className="research-universe__field" viewBox="0 0 1440 720" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id={ambientGradientId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="var(--experience-accent)" stopOpacity="0" />
            <stop offset="0.62" stopColor="var(--experience-accent)" stopOpacity="0.08" />
            <stop offset="1" stopColor="var(--experience-accent)" stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id={focusGradientId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="var(--experience-accent)" stopOpacity="0" />
            <stop offset="0.56" stopColor="var(--experience-accent)" stopOpacity="0.09" />
            <stop offset="1" stopColor="var(--experience-accent)" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        <g data-universe-composition="mobile" className="research-universe__composition research-universe__composition--mobile">
          <g data-universe-ambient-layer data-universe-horizon-layer data-context-state={state.context} className="research-universe__ambient research-universe__horizon" fill={`url(#${ambientGradientId})`}>
            <path d="M-80 602C230 378 524 287 802 312C1052 335 1268 436 1518 640V760H-80Z" />
            <path d="M-120 690C214 530 539 480 846 507C1101 529 1322 604 1530 738H-120Z" />
          </g>
          <g data-universe-observation-layer data-universe-noise-layer data-motion-stage="market-noise" data-motion-at="0.0" data-observation-state={state.observation} className="research-universe__observation research-universe__noise">
            <g data-universe-depth-plane className="research-universe__depth-plane research-universe__depth-plane--far">
              <path data-observation-trace d="M48 118c34-18 68-17 99 2" />
              <path data-observation-trace d="M278 72c31 3 58 17 79 39" />
              <path data-observation-trace d="M565 142c30-21 66-22 101-4" />
              <path data-observation-trace d="M886 86c33 7 59 24 78 49" />
            </g>
            <g data-universe-depth-plane className="research-universe__depth-plane research-universe__depth-plane--middle">
              <path data-observation-trace d="M76 286c43-25 85-23 123 5" />
              <path data-observation-trace d="M349 241c39 6 71 25 94 56" />
              <path data-observation-trace d="M673 270c44-21 86-16 124 13" />
              <path data-observation-trace d="M1031 225c36 11 65 32 85 64" />
            </g>
            <g data-universe-depth-plane className="research-universe__depth-plane research-universe__depth-plane--near">
              <path data-observation-trace d="M14 493c58-31 115-27 167 11" />
              <path data-observation-trace d="M355 449c48 4 90 26 123 66" />
              <path data-observation-trace d="M759 461c50-25 103-17 153 23" />
              <path data-observation-trace d="M1170 398c45 16 79 46 103 88" />
            </g>
          </g>
          <g data-universe-recognition-layer data-motion-stage="signal-recognition" data-motion-at="0.4" data-consistency-state={state.consistency} data-distribution-state={state.distribution} className="research-universe__recognition">
            <path data-recognition-band className="research-universe__recognition-band" d="M92 238C382 252 640 329 914 472C1074 556 1219 590 1395 581L1420 637C1228 651 1053 608 880 520C622 389 374 314 79 299Z" />
            <path data-directional-filament d="M47 195C374 219 657 315 941 482C1082 565 1217 594 1398 583" />
            <path data-directional-filament d="M35 302C364 305 648 367 951 500C1092 562 1247 597 1411 593" />
            <path data-directional-filament d="M77 411C385 378 673 405 973 521C1114 576 1255 605 1405 607" />
            <path data-directional-filament d="M177 535C460 448 725 444 997 546C1135 598 1268 617 1393 614" />
          </g>
          <g data-universe-focus-layer data-motion-stage="focus-condensation" data-motion-at="0.8" data-evidence-state={state.evidence} data-focus-state={state.focus} className="research-universe__focus">
            <path data-focus-region-halo data-focus-basin-halo className="research-universe__focus-halo" d="M917 645C964 499 1088 397 1232 384C1346 374 1447 419 1512 505" />
            <path data-focus-region-edge className="research-universe__focus-edge" d="M1012 604C1048 486 1145 424 1255 430C1350 435 1419 493 1444 577" />
            <path data-focus-region-boundary data-focus-basin-boundary className="research-universe__focus-basin" fill={`url(#${focusGradientId})`} d="M1054 548C1097 457 1205 413 1304 445C1384 471 1421 556 1384 630C1342 713 1236 742 1144 703C1067 671 1019 622 1054 548Z" />
          </g>
        </g>

        <g data-universe-composition="desktop" className="research-universe__composition research-universe__composition--desktop">
          <g data-universe-ambient-layer data-universe-horizon-layer data-context-state={state.context} className="research-universe__ambient research-universe__horizon" fill={`url(#${ambientGradientId})`}>
            <path d="M-96 604C169 334 492 183 827 190C1080 195 1291 288 1534 504V764H-96Z" />
            <path d="M-118 690C206 470 536 381 880 408C1146 429 1366 524 1542 679V764H-118Z" />
            <path className="research-universe__ambient-sweep" d="M-40 469C301 200 679 123 1031 219C1226 272 1383 368 1493 482C1224 343 995 306 741 334C444 367 219 424-40 469Z" />
          </g>
          <g data-universe-observation-layer data-universe-noise-layer data-motion-stage="market-noise" data-motion-at="0.0" data-observation-state={state.observation} className="research-universe__observation research-universe__noise">
            <g data-universe-depth-plane className="research-universe__depth-plane research-universe__depth-plane--far">
              <path data-observation-trace d="M42 113c26-15 53-14 76 2" />
              <path data-observation-trace d="M199 63c24 2 45 13 62 31" />
              <path data-observation-trace d="M371 129c25-16 52-17 78-3" />
              <path data-observation-trace d="M551 75c26 5 47 19 62 39" />
              <path data-observation-trace d="M741 137c28-14 55-12 80 5" />
              <path data-observation-trace d="M956 81c24 7 44 21 58 42" />
            </g>
            <g data-universe-depth-plane className="research-universe__depth-plane research-universe__depth-plane--middle">
              <path data-observation-trace d="M79 270c34-20 67-18 97 4" />
              <path data-observation-trace d="M272 219c31 5 56 20 75 44" />
              <path data-observation-trace d="M476 281c32-16 65-13 94 8" />
              <path data-observation-trace d="M679 230c30 7 54 23 71 47" />
              <path data-observation-trace d="M893 294c34-15 68-10 97 13" />
              <path data-observation-trace d="M1120 232c28 10 51 28 67 52" />
            </g>
            <g data-universe-depth-plane className="research-universe__depth-plane research-universe__depth-plane--near">
              <path data-observation-trace d="M28 461c43-25 86-22 124 8" />
              <path data-observation-trace d="M244 522c41-18 81-11 115 19" />
              <path data-observation-trace d="M461 442c38 1 70 18 95 49" />
              <path data-observation-trace d="M684 526c42-22 84-17 121 14" />
              <path data-observation-trace d="M923 455c38 8 70 29 92 61" />
              <path data-observation-trace d="M1197 497c39-19 80-12 117 20" />
            </g>
          </g>
          <g data-universe-recognition-layer data-motion-stage="signal-recognition" data-motion-at="0.4" data-consistency-state={state.consistency} data-distribution-state={state.distribution} className="research-universe__recognition">
            <path data-recognition-band className="research-universe__recognition-band" d="M122 185C386 222 660 328 925 474C1083 561 1228 582 1415 551L1433 615C1226 653 1052 622 883 529C625 387 365 285 108 247Z" />
            <path data-directional-filament d="M62 143C368 183 650 292 937 469C1080 557 1225 585 1412 553" />
            <path data-directional-filament d="M41 247C349 268 643 351 946 492C1091 559 1243 588 1421 571" />
            <path data-directional-filament d="M58 354C359 342 657 393 964 516C1108 574 1259 598 1418 590" />
            <path data-directional-filament d="M119 468C410 409 684 430 985 540C1121 590 1261 609 1407 606" />
            <path data-directional-filament d="M235 577C492 473 746 464 1008 565C1140 616 1271 622 1394 615" />
          </g>
          <g data-universe-focus-layer data-motion-stage="focus-condensation" data-motion-at="0.8" data-evidence-state={state.evidence} data-focus-state={state.focus} className="research-universe__focus">
            <path data-focus-region-halo data-focus-basin-halo className="research-universe__focus-halo" d="M862 696C915 479 1051 335 1225 315C1367 299 1476 368 1530 482" />
            <path data-focus-region-edge className="research-universe__focus-edge" d="M965 630C1002 461 1117 370 1252 375C1374 380 1460 461 1487 577" />
            <path data-focus-region-boundary data-focus-basin-boundary className="research-universe__focus-basin" fill={`url(#${focusGradientId})`} d="M1021 538C1062 411 1193 343 1315 382C1422 416 1476 529 1430 631C1380 743 1241 780 1123 729C1021 685 984 650 1021 538Z" />
          </g>
        </g>
      </svg>
      <figcaption id={captionId} className="sr-only">{state.description}</figcaption>
    </figure>
  );
}
