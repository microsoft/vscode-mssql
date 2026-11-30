/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { useId } from "react";

export interface SqlAppsLogoProps {
    /** Width and height in pixels. */
    size?: number;
    className?: string;
}

/*
 * Traced from the sql-apps repo's content/icons/sql-apps.png (1254 px), measured in a 96-unit
 * box. The database is three stacked discs (center x 45.5, radii 31.2 x 9.85): its top face at
 * y 18.85, seams at 35.4 and 52, and its bottom at 68.95. The app ribbon wraps behind the
 * database and folds forward into the front panel.
 */
const CX = 45.5;
const RX = 31.2;
const RY = 9.85;
const LEFT = CX - RX;
const RIGHT = CX + RX;
const TOP = 18.85;
const SEAMS = [35.4, 52];
/** Shadow under each seam: opacity at the seam, and at the bottom of the disc below it. */
const SEAM_SHADE: [number, number][] = [
    [0.35, 0],
    [0.2, 0.05],
];
/**
 * Left-to-right color of each disc, top disc first: cyan on the lit left side to deep blue on the
 * right. The lower discs are a more saturated mid-blue.
 */
const TIER_STOPS: [number, string][][] = [
    [
        [0, "#63CEFB"],
        [0.15, "#45B9F8"],
        [0.45, "#1E86F4"],
        [0.7, "#0B4CC4"],
        [1, "#05349E"],
    ],
    [
        [0, "#36B2F8"],
        [0.12, "#2EAAF6"],
        [0.25, "#248DF8"],
        [0.41, "#1869DF"],
        [0.6, "#0B4CC4"],
        [1, "#05349E"],
    ],
    [
        [0, "#2597F6"],
        [0.12, "#2393F5"],
        [0.25, "#1E7DF2"],
        [0.41, "#1866DB"],
        [0.55, "#0D46BA"],
        [1, "#05349E"],
    ],
];
const BOTTOM = 68.95;

/** The side of one disc, from its top center line down to its front bottom curve. */
const tier = (top: number, bottom: number) =>
    `M${LEFT} ${top} V${bottom} A${RX} ${RY} 0 0 0 ${RIGHT} ${bottom} V${top} Z`;

const BODY = `M${LEFT} ${TOP} V${BOTTOM} A${RX} ${RY} 0 0 0 ${RIGHT} ${BOTTOM} V${TOP} Z`;

/** Decorative: screen readers skip it. */
export const SqlAppsLogo = ({ size = 88, className }: SqlAppsLogoProps) => {
    // Gradient IDs must be unique per document, in case the logo renders more than once.
    const id = useId().replace(/:/g, "");
    const ref = (name: string) => `url(#${id}-${name})`;
    const gid = (name: string) => `${id}-${name}`;
    // Top disc first; drawn in reverse so each disc overlaps the one below it.
    const tiers: [number, number][] = [
        [TOP, SEAMS[0]],
        [SEAMS[0], SEAMS[1]],
        [SEAMS[1], BOTTOM],
    ];

    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 96 96"
            className={className}
            aria-hidden="true"
            focusable="false">
            <defs>
                {TIER_STOPS.map((stops, i) => (
                    <linearGradient
                        key={i}
                        id={gid(`tier${i}`)}
                        gradientUnits="userSpaceOnUse"
                        x1={LEFT}
                        y1="0"
                        x2={RIGHT}
                        y2="0">
                        {stops.map(([offset, color]) => (
                            <stop key={offset} offset={offset} stopColor={color} />
                        ))}
                    </linearGradient>
                ))}
                {/* Each lower disc is shadowed just under the disc above it. */}
                {SEAMS.map((seam, i) => (
                    <linearGradient
                        key={seam}
                        id={gid(`seam${i}`)}
                        gradientUnits="userSpaceOnUse"
                        x1="0"
                        y1={seam}
                        x2="0"
                        y2={seam + 16}>
                        <stop offset="0" stopColor="#0A3DB8" stopOpacity={SEAM_SHADE[i][0]} />
                        <stop offset="1" stopColor="#0A3DB8" stopOpacity={SEAM_SHADE[i][1]} />
                    </linearGradient>
                ))}
                {/* The ribbon shades the database just left of the front panel. */}
                <linearGradient
                    id={gid("ribbonShadow")}
                    gradientUnits="userSpaceOnUse"
                    x1="37"
                    y1="0"
                    x2="48.5"
                    y2="0">
                    <stop offset="0" stopColor="#021A7A" stopOpacity="0" />
                    <stop offset="1" stopColor="#021A7A" stopOpacity="0.5" />
                </linearGradient>
                <clipPath id={gid("bodyClip")}>
                    <path d={BODY} />
                </clipPath>
                <linearGradient
                    id={gid("rim")}
                    gradientUnits="userSpaceOnUse"
                    x1={LEFT}
                    y1="0"
                    x2={RIGHT}
                    y2="0">
                    <stop offset="0" stopColor="#B0EAFE" />
                    <stop offset="0.25" stopColor="#90D8F9" />
                    <stop offset="0.5" stopColor="#53BEF9" />
                    <stop offset="0.73" stopColor="#2CA0F8" />
                    <stop offset="1" stopColor="#1A89FC" />
                </linearGradient>
                <linearGradient
                    id={gid("well")}
                    gradientUnits="userSpaceOnUse"
                    x1="19.8"
                    y1="0"
                    x2="71.4"
                    y2="0">
                    <stop offset="0" stopColor="#2A9CF1" />
                    <stop offset="0.3" stopColor="#2189EB" />
                    <stop offset="0.5" stopColor="#186EDB" />
                    <stop offset="0.75" stopColor="#0D52CA" />
                    <stop offset="1" stopColor="#0446C4" />
                </linearGradient>
                <linearGradient
                    id={gid("strip")}
                    gradientUnits="userSpaceOnUse"
                    x1="0"
                    y1="30.3"
                    x2="0"
                    y2="34.5">
                    <stop offset="0" stopColor="#6A36D0" />
                    <stop offset="1" stopColor="#361B9E" />
                </linearGradient>
                {/* Inside of the fold: light at the fold line, dark where the front panel shades it. */}
                <linearGradient
                    id={gid("inside")}
                    gradientUnits="userSpaceOnUse"
                    x1="70"
                    y1="34.6"
                    x2="74"
                    y2="53">
                    <stop offset="0" stopColor="#B677EC" />
                    <stop offset="0.45" stopColor="#7A4AD5" />
                    <stop offset="1" stopColor="#4424B0" />
                </linearGradient>
                <linearGradient
                    id={gid("insideEdge")}
                    gradientUnits="userSpaceOnUse"
                    x1="82.5"
                    y1="0"
                    x2="88.7"
                    y2="0">
                    <stop offset="0" stopColor="#1A0870" stopOpacity="0.25" />
                    <stop offset="1" stopColor="#1A0870" stopOpacity="0" />
                </linearGradient>
                <linearGradient
                    id={gid("front")}
                    gradientUnits="userSpaceOnUse"
                    x1="48.3"
                    y1="46"
                    x2="82.9"
                    y2="72">
                    <stop offset="0" stopColor="#FBE3FB" />
                    <stop offset="0.3" stopColor="#E2BFF9" />
                    <stop offset="0.6" stopColor="#B39AF8" />
                    <stop offset="1" stopColor="#6C6CF8" />
                </linearGradient>
            </defs>

            {/* Ribbon strip behind the database. */}
            <path d="M70 29 L86.8 32.6 L70 36.4 Z" fill={ref("strip")} />

            {/* Database: bottom disc first, so each disc above overlaps the one below. */}
            {tiers
                .map(([top, bottom], i) => (
                    <g key={top}>
                        <path d={tier(top, bottom)} fill={ref(`tier${i}`)} />
                        {i > 0 && <path d={tier(top, bottom)} fill={ref(`seam${i - 1}`)} />}
                    </g>
                ))
                .reverse()}
            <rect
                x="30"
                y="40.5"
                width="20"
                height="40"
                fill={ref("ribbonShadow")}
                clipPath={ref("bodyClip")}
            />
            <ellipse cx={CX} cy={TOP} rx={RX} ry={RY} fill={ref("rim")} />
            <ellipse cx="45.6" cy="19" rx="25.8" ry="7.15" fill={ref("well")} />

            {/* Inside of the ribbon's fold, over the database. */}
            <path
                d="M50.2 40.6 L86 32.5 Q88.7 32 88.7 35.5 V67.5 Q88.7 70.5 85.5 71.2 L82 72 L50.2 45 Z"
                fill={ref("inside")}
            />
            <path
                d="M82.5 52 H88.7 V67.5 Q88.7 70.5 85.5 71.2 L82.5 71.9 Z"
                fill={ref("insideEdge")}
            />
            <path
                d="M52.6 40.1 L86 32.5 Q87.6 32.2 88.3 33.4"
                fill="none"
                stroke="#D69BFA"
                strokeOpacity="0.8"
                strokeWidth="0.45"
            />

            {/* Front panel. */}
            <path
                d="M48.3 45.5 C48.3 43.3 49.3 41.7 50.8 41.5 Q51.8 41.5 53 43.1 L79.6 50.7 Q82.9 51.7 82.9 55.4 V83.4 Q82.9 87.6 78.9 86.9 L52.5 79 Q48.3 77.8 48.3 73.8 Z"
                fill={ref("front")}
            />
            {/* The curl's rolled lip, with the back of the fold showing under it. */}
            <path
                d="M49.4 41.9 Q51.2 40.3 52.8 40.3"
                fill="none"
                stroke="#F6D4F8"
                strokeWidth="0.8"
                strokeLinecap="round"
            />
            <path
                d="M48.3 73 V45.5 C48.3 43.3 49.3 41.7 50.8 41.5 Q51.8 41.5 53 43.1 L79.6 50.7"
                fill="none"
                stroke="#FFF2FF"
                strokeOpacity="0.6"
                strokeWidth="0.5"
            />
        </svg>
    );
};
