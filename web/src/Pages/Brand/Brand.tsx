import { Box, Button, Container, Link as MuiLink, Typography } from "@mui/material";
import { useLocalizedPath } from "@yasserzakywafaa/client-core/web/i18n";
import { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { routes } from "src/application/routes";
import { fontMono } from "src/application/shared/themes";
import Page from "src/components/shared/Page/Page";
import { Scene, SceneHead, SceneName } from "src/components/shared/Scene";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import {
  BRAND_TEXT_VERSION,
  BRAND_VERSION,
  LOGO_PACK,
  colorRoles,
  contrastLevel,
  contrastPairs,
  elementRoles,
  grounds,
  logoFiles,
  pairRatio,
  statusRoles,
  typeScale,
} from "./brand";
import { FORMAT_LANGUAGES, sampleDate, sampleQuantity } from "./formats";
import { brandText } from "./text";

const LANGUAGE_NAMES = { en: "English", de: "Deutsch", fr: "Français", ar: "العربية" };

/** A numbered chapter: the title on the start side, its content beside it. */
const Chapter = ({ n, id, title, children }: { n: number; id: string; title: string; children: ReactNode }) => (
  <Box component="section" id={id} aria-labelledby={`${id}-title`} sx={{ borderTop: 1, borderColor: "text.primary", pt: 2.5, pb: { xs: 7, md: 11 } }}>
    <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 3fr) minmax(0, 9fr)" }, columnGap: 6, rowGap: 3 }}>
      <Box>
        <Typography component="p" sx={{ fontFamily: fontMono, fontSize: "0.8125rem", color: "text.secondary", mb: 1 }} aria-hidden>
          {String(n).padStart(2, "0")}
        </Typography>
        <Typography id={`${id}-title`} variant="h3" component="h2">
          {title}
        </Typography>
      </Box>
      <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 5 }}>{children}</Box>
    </Box>
  </Box>
);

const Lead = ({ children }: { children: ReactNode }) => (
  <Typography sx={{ fontSize: "1.125rem", maxWidth: "62ch" }}>{children}</Typography>
);

const Sub = ({ title, body, children }: { title: string; body?: string; children: ReactNode }) => (
  <Box>
    <Typography variant="h5" component="h3">
      {title}
    </Typography>
    {body && <Typography sx={{ mt: 0.75, color: "text.secondary", maxWidth: "62ch" }}>{body}</Typography>}
    <Box sx={{ mt: 2.5 }}>{children}</Box>
  </Box>
);

/** Term and explanation, two per row. */
const Defs = ({ items }: { items: [string, string][] }) => (
  <Box
    component="dl"
    sx={{ m: 0, display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" }, columnGap: 5, rowGap: 3 }}
  >
    {items.map(([term, body]) => (
      <Box key={term} sx={{ borderTop: 1, borderColor: "divider", pt: 1.5 }}>
        <Typography component="dt" sx={{ fontWeight: 600 }}>
          {term}
        </Typography>
        <Typography component="dd" sx={{ m: 0, mt: 0.5, color: "text.secondary" }}>
          {body}
        </Typography>
      </Box>
    ))}
  </Box>
);

const Table = ({ head, rows, minWidth = 520 }: { head: ReactNode[]; rows: ReactNode[][]; minWidth?: number }) => (
  <Box sx={{ overflowX: "auto", border: 1, borderColor: "text.primary", bgcolor: "background.paper" }} tabIndex={0}>
    <Box
      component="table"
      sx={{
        width: "100%",
        minWidth,
        borderCollapse: "collapse",
        "& th, & td": { textAlign: "start", verticalAlign: "middle", px: 2, py: 1.25, borderBottom: 1, borderColor: "divider", fontSize: "0.9375rem" },
        "& thead th": { fontSize: "0.8125rem", fontWeight: 600, color: "text.secondary", borderColor: "borderStrong" },
        "& tbody th": { fontWeight: 600 },
        "& tbody tr:last-of-type > *": { borderBottom: 0 },
      }}
    >
      <thead>
        <tr>
          {head.map((cell, i) => (
            <th key={i} scope="col">
              {cell}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, r) => (
          <tr key={r}>
            {row.map((cell, i) =>
              i ? (
                <td key={i}>{cell}</td>
              ) : (
                <th key={i} scope="row">
                  {cell}
                </th>
              ),
            )}
          </tr>
        ))}
      </tbody>
    </Box>
  </Box>
);

/** A figure or date that keeps its own direction and stays on one line. */
const Fixed = ({ children }: { children: ReactNode }) => (
  <Box component="bdi" sx={{ whiteSpace: "nowrap" }}>
    {children}
  </Box>
);

const Swatch = ({ hex }: { hex: string }) => (
  <Box component="span" sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
    <Box component="span" aria-hidden sx={{ width: 28, height: 28, bgcolor: hex, border: 1, borderColor: "borderStrong", flex: "none" }} />
    <Box component="bdi" sx={{ fontFamily: fontMono, fontSize: "0.8125rem" }}>
      {hex}
    </Box>
  </Box>
);

const Donts = ({ label, items }: { label: string; items: string[] }) => (
  <Box>
    <Typography variant="h5" component="h3">
      {label}
    </Typography>
    <Box component="ul" sx={{ m: 0, mt: 2, p: 0, listStyle: "none", display: "grid", gridTemplateColumns: { sm: "repeat(2, minmax(0, 1fr))" }, columnGap: 5 }}>
      {items.map((item) => (
        <Box component="li" key={item} sx={{ display: "flex", gap: 1.5, alignItems: "baseline", borderTop: 1, borderColor: "divider", py: 1.25 }}>
          <Box component="svg" viewBox="0 0 10 10" aria-hidden sx={{ width: 10, height: 10, flex: "none", stroke: "var(--mui-palette-error-main)", strokeWidth: 1.75 }}>
            <path d="M1 1l8 8M9 1l-8 8" />
          </Box>
          <Typography>{item}</Typography>
        </Box>
      ))}
    </Box>
  </Box>
);

/** The mark inside its clear space, with the space measured. */
const ClearSpace = ({ label }: { label: string }) => (
  <Box component="figure" sx={{ m: 0, border: 1, borderColor: "text.primary", bgcolor: "background.paper", p: { xs: 2, sm: 4 } }}>
    <Box
      component="svg"
      viewBox="-400 -262 6000 1604"
      role="img"
      aria-label={label}
      sx={{
        display: "block",
        width: "100%",
        height: "auto",
        direction: "ltr",
        "& path, & rect, & line": { vectorEffect: "non-scaling-stroke" },
        "& .on-dark, .dark & .on-light": { display: "none" },
        ".dark & .on-dark": { display: "inline" },
      }}
    >
      {/* 756 high: the clear space is 378 on every side. */}
      <g fill="none" stroke="var(--mui-palette-borderStrong)" strokeDasharray="4 4">
        <rect x={-356} y={-216} width={4890} height={1512} />
        <rect x={22} y={162} width={4134} height={756} />
      </g>
      <g fill="rgba(var(--mui-palette-primary-mainChannel) / 0.12)" stroke="var(--mui-palette-primary-main)">
        <rect x={-356} y={351} width={378} height={378} />
        <rect x={4156} y={351} width={378} height={378} />
        <rect x={1900} y={-216} width={378} height={378} />
        <rect x={1900} y={918} width={378} height={378} />
      </g>
      <image className="on-light" href="/brand/meterz_logo_light.svg" x={22} y={162} width={4134} height={756} />
      <image className="on-dark" href="/brand/meterz_logo_dark.svg" x={22} y={162} width={4134} height={756} />
      <g stroke="var(--mui-palette-text-secondary)">
        <line x1={4800} x2={4800} y1={162} y2={918} />
        <line x1={4740} x2={4860} y1={162} y2={162} />
        <line x1={4740} x2={4860} y1={918} y2={918} />
      </g>
      <text x={4900} y={600} fontSize={170} fill="currentColor" fontFamily={fontMono}>
        2x
      </text>
      <text x={-167} y={600} fontSize={170} textAnchor="middle" fill="currentColor" fontFamily={fontMono}>
        x
      </text>
    </Box>
    <Typography component="figcaption" variant="body2" color="textSecondary" sx={{ mt: 2 }}>
      {label}
    </Typography>
  </Box>
);

const BrandPage = () => {
  const { t: translate, i18n } = useTranslation("common");
  const { t: tPage } = useTranslation("page");
  const localizedPath = useLocalizedPath();
  const text = brandText(i18n.language);
  const arabic = i18n.language.startsWith("ar");
  const ratioFormat = useNumberFormat(1);

  const colorName = (key: string) =>
    key === "white" ? text.color.white : ({ ...text.color.roles, ...text.color.elements } as Record<string, [string, string]>)[key][0];
  const colorHead = [text.color.role, text.color.light, text.color.dark, text.color.use];
  const ratio = (pair: (typeof contrastPairs)[number], scheme: "light" | "dark") => {
    const value = pairRatio(pair, scheme);
    return (
      <Box component="bdi" sx={{ fontFamily: fontMono, fontSize: "0.8125rem" }}>
        {ratioFormat(value)} : 1 · {contrastLevel(value)}
      </Box>
    );
  };

  return (
    <Page title={`${text.title} | Meterz`} fullWidth seo={{ description: text.dek, segment: routes.brand }}>
      <SceneHead scene="mark" minHeight={460}>
        <Typography sx={{ fontFamily: fontMono, fontSize: "0.8125rem", color: "text.secondary", mb: 1.5 }}>
          {text.version} <bdi>{BRAND_VERSION}</bdi>
        </Typography>
        <Typography variant="h1">{text.title}</Typography>
        <Typography sx={{ mt: 2, color: "text.secondary", fontSize: "1.125rem", maxWidth: "46ch" }}>{text.dek}</Typography>
        <Box sx={{ mt: 3, display: "flex", flexWrap: "wrap", gap: 1.5 }}>
          <Button variant="contained" size="large" href={LOGO_PACK} download>
            {text.logoPack}
          </Button>
          <Button variant="outlined" size="large" href={BRAND_TEXT_VERSION}>
            {text.asText}
          </Button>
        </Box>
      </SceneHead>

      <Container maxWidth="lg" sx={{ pt: { xs: 5, md: 3 }, pb: { xs: 2, md: 4 } }}>
        <Chapter n={1} id="rules" title={text.rules.title}>
          <Defs items={text.rules.items} />
        </Chapter>

        <Chapter n={2} id="about" title={text.about.title}>
          <Lead>{text.about.body}</Lead>
          <Box sx={{ border: 1, borderColor: "text.primary", bgcolor: "background.paper", p: { xs: 2.5, md: 4 } }}>
            <Typography variant="h2" component="p">
              {tPage("features.heroHeadline")}
            </Typography>
            <Typography sx={{ mt: 2, color: "text.secondary", maxWidth: "62ch" }}>{tPage("features.heroSubheadline")}</Typography>
          </Box>
          <Defs items={text.about.promises} />
        </Chapter>

        <Chapter n={3} id="naming" title={text.naming.title}>
          <Table head={text.naming.head} rows={text.naming.rows.map(([use, good, bad]) => [use, good, <s key="bad">{bad}</s>])} />
        </Chapter>

        <Chapter n={4} id="voice" title={text.voice.title}>
          <Defs items={text.voice.items} />
          <Sub title={text.voice.formats}>
            <Table
              minWidth={720}
              head={["", ...FORMAT_LANGUAGES.map((language) => LANGUAGE_NAMES[language])]}
              rows={[
                [text.voice.formatRows.spelling, ...text.voice.spelling],
                [text.voice.formatRows.number, ...FORMAT_LANGUAGES.map((language) => <Fixed key={language}>{sampleQuantity(language)}</Fixed>)],
                [text.voice.formatRows.date, ...FORMAT_LANGUAGES.map((language) => <Fixed key={language}>{sampleDate(language)}</Fixed>)],
                [text.voice.formatRows.address, ...text.voice.address],
              ]}
            />
          </Sub>
        </Chapter>

        <Chapter n={5} id="logo" title={text.logo.title}>
          <Lead>{text.logo.meaning}</Lead>
          <ClearSpace label={text.logo.clearSpace} />
          <Defs items={text.logo.facts} />
          <Sub title={text.logo.files}>
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(3, minmax(0, 1fr))" }, gap: 2 }}>
              {logoFiles.map(({ key, ground, src, png }) => (
                <Box key={key} sx={{ border: 1, borderColor: "borderStrong", bgcolor: "background.paper", display: "flex", flexDirection: "column" }}>
                  <Box sx={{ height: 132, display: "grid", placeItems: "center", p: 3, bgcolor: grounds[ground], borderBottom: 1, borderColor: "borderStrong" }}>
                    <Box component="img" src={src} alt="" sx={{ maxWidth: "100%", height: key.startsWith("avatar") ? 88 : key.startsWith("mark") ? 52 : 30 }} />
                  </Box>
                  <Box sx={{ p: 2, flex: 1, display: "flex", flexDirection: "column", gap: 1, justifyContent: "space-between" }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {text.logo.file[key]}
                    </Typography>
                    <Box sx={{ display: "flex", gap: 2 }}>
                      {[src, ...(png ? [png] : [])].map((file) => {
                        const format = file.split(".").pop()!.toUpperCase();
                        return (
                          <MuiLink key={file} href={file} download variant="body2" sx={{ fontWeight: 600 }} aria-label={`${text.logo.file[key]}, ${format}`}>
                            {format}
                          </MuiLink>
                        );
                      })}
                    </Box>
                  </Box>
                </Box>
              ))}
            </Box>
          </Sub>
          <Donts label={text.dont} items={text.logo.donts} />
        </Chapter>

        <Chapter n={6} id="colour" title={text.color.title}>
          <Lead>{text.color.body}</Lead>
          <Table minWidth={640} head={colorHead} rows={colorRoles.map(({ key, light, dark }) => [text.color.roles[key][0], <Swatch key="l" hex={light} />, <Swatch key="d" hex={dark} />, text.color.roles[key][1]])} />
          <Sub title={text.color.elementsTitle} body={text.color.elementsBody}>
            <Table minWidth={640} head={colorHead} rows={elementRoles.map(({ key, light, dark }) => [text.color.elements[key][0], <Swatch key="l" hex={light} />, <Swatch key="d" hex={dark} />, text.color.elements[key][1]])} />
          </Sub>
          <Sub title={text.color.statusTitle} body={text.color.statusBody}>
            <Table minWidth={640} head={colorHead} rows={statusRoles.map(({ key, light, dark }) => [text.color.status[key][0], <Swatch key="l" hex={light} />, <Swatch key="d" hex={dark} />, text.color.status[key][1]])} />
          </Sub>
          <Sub title={text.color.contrastTitle} body={text.color.contrastBody}>
            <Table
              head={["", text.color.light, text.color.dark]}
              rows={contrastPairs.map((pair) => [`${colorName(pair.text)} ${text.color.on} ${colorName(pair.ground)}`, ratio(pair, "light"), ratio(pair, "dark")])}
            />
          </Sub>
        </Chapter>

        <Chapter n={7} id="type" title={text.type.title}>
          <Lead>{text.type.body}</Lead>
          <Defs items={text.type.fonts} />
          <Box sx={{ border: 1, borderColor: "text.primary", bgcolor: "background.paper" }}>
            {typeScale.map(({ key, variant, font, weight, size, line, lineArabic }) => (
              <Box key={key} sx={{ p: { xs: 2, md: 3 }, borderBottom: 1, borderColor: "divider", "&:last-of-type": { borderBottom: 0 } }}>
                <Typography variant={variant ?? "body1"} component="p" sx={{ overflowWrap: "anywhere", ...(!variant && { fontFamily: fontMono, fontSize: "0.9375rem", whiteSpace: "pre-wrap" }) }}>
                  <bdi>{text.type.scale[key][1]}</bdi>
                </Typography>
                <Box sx={{ mt: 1.5, display: "flex", flexWrap: "wrap", columnGap: 3, rowGap: 0.5, color: "text.secondary", fontSize: "0.8125rem" }}>
                  <Box component="span" sx={{ fontWeight: 600, color: "text.primary" }}>{text.type.scale[key][0]}</Box>
                  <bdi>{arabic && variant ? "IBM Plex Sans Arabic" : font} {weight}</bdi>
                  <bdi>{size}</bdi>
                  <span>{text.type.head[3]} <bdi>{(arabic && lineArabic) || line}</bdi></span>
                </Box>
              </Box>
            ))}
          </Box>
          <Donts label={text.dont} items={text.type.donts} />
        </Chapter>

        <Chapter n={8} id="layout" title={text.layout.title}>
          <Defs items={text.layout.items} />
        </Chapter>

        <Chapter n={9} id="motion" title={text.motion.title}>
          <Lead>{text.motion.body}</Lead>
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" }, gap: 2 }}>
            {(Object.keys(text.motion.scenes) as SceneName[]).map((scene) => (
              <Box key={scene} sx={{ border: 1, borderColor: "borderStrong", bgcolor: "background.paper", "&:last-of-type:nth-of-type(odd)": { gridColumn: "1 / -1" } }}>
                <Box sx={{ height: 260, borderBottom: 1, borderColor: "divider" }}>
                  <Scene name={scene} layout="box" />
                </Box>
                <Box sx={{ p: 2 }}>
                  <Typography sx={{ fontWeight: 600 }}>{text.motion.scenes[scene][0]}</Typography>
                  <Typography variant="body2" color="textSecondary" sx={{ mt: 0.5 }}>
                    {text.motion.scenes[scene][1]}
                  </Typography>
                </Box>
              </Box>
            ))}
          </Box>
          <Box component="ol" sx={{ m: 0, p: 0, listStyle: "none", counterReset: "rule" }}>
            {text.motion.rules.map((rule, i) => (
              <Box component="li" key={rule} sx={{ display: "flex", gap: 2, alignItems: "baseline", borderTop: 1, borderColor: "divider", py: 1.25 }}>
                <Box component="span" aria-hidden sx={{ fontFamily: fontMono, fontSize: "0.8125rem", color: "text.secondary", minWidth: 16 }}>
                  {i + 1}
                </Box>
                <Typography>{rule}</Typography>
              </Box>
            ))}
          </Box>
        </Chapter>

        <Chapter n={10} id="use" title={text.use.title}>
          <Box component="ul" sx={{ m: 0, p: 0, listStyle: "none" }}>
            {text.use.items.map((item) => (
              <Typography component="li" key={item} sx={{ borderTop: 1, borderColor: "divider", py: 1.5, maxWidth: "none" }}>
                {item}
              </Typography>
            ))}
          </Box>
          <Typography>
            {text.use.contact}{" "}
            <MuiLink component={Link} to={localizedPath(routes.contact)} sx={{ fontWeight: 600 }} title={translate("nav.contact")}>
              {text.use.contactLink}
            </MuiLink>
          </Typography>
        </Chapter>
      </Container>
    </Page>
  );
};

export default BrandPage;
