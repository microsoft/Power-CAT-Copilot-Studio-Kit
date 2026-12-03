# @copilotstudio/theme

The **Copilot Studio Design System** — a design-team-owned Fluent UI v9 **theme**
and **design-token catalogue** for Copilot Studio surfaces.

**This is not a component library.** It ships two things and nothing else:

1. **A Fluent theme** (`light` / `dark` / `highContrast`) you drop into a
   `FluentProvider`. Once it's on, every Fluent component — `Button`, `Dialog`,
   `Input`, `Dropdown`, … — renders on-brand automatically. You style nothing.
2. **A design token catalogue** (`copilotStudioTokens`) — the raw, named design
   primitives (brand ramp, neutrals, status colors, radii, shadows, typography)
   for the rare cases where you write custom CSS/Griffel and need a specific
   value. No team should ever hand-pick a hex or px again.

## Why this exists

We support a small number of teams and did **not** want a component library
redundant with Fluent (governance burden, drift, another thing to maintain).
Instead the design team owns _one small package_ — a theme and a token list —
that every team imports. The theme does the styling; the tokens cover the edges.
This repository is standalone and owned by the design team so it can evolve and
publish independently of any product codebase.

## At a glance

|                  |                                                                            |
| ---------------- | -------------------------------------------------------------------------- |
| **Install**      | `pnpm add @copilotstudio/theme`                                            |
| **Peers**        | `@fluentui/react-components`, `react`, `react-dom` (you already have them) |
| **Scope / feed** | `@copilotstudio` → internal `CCI-DesignSystem` ADO feed                    |
| **Ships**        | compiled `dist/` (JS + `.d.ts`) — no TypeScript source                     |
| **Owner**        | Design team                                                                |
| **Explore**      | `pnpm run storybook`                                                       |

`.npmrc` in your consuming repo needs the scope mapping (one line):

```
@copilotstudio:registry=https://pkgs.dev.azure.com/msazure/CCI/_packaging/CCI-DesignSystem/npm/registry/
```

## Usage — Tier 1: just use the theme (99% of cases)

Wrap your app once. Then use Fluent components with **zero styling**.

```tsx
import { FluentProvider } from "@fluentui/react-components";
import { copilotStudioTheme, COPILOT_STUDIO_FONT_FAMILY } from "@copilotstudio/theme";

export function App() {
  return (
    <FluentProvider
      theme={{ ...copilotStudioTheme.light, fontFamilyBase: COPILOT_STUDIO_FONT_FAMILY }}
    >
      {/* Every Fluent component below is now on-brand. */}
      <Button appearance="primary">Save</Button>
    </FluentProvider>
  );
}
```

Dark / high-contrast are the same object under `.dark` / `.highContrast`.

## Usage — Tier 2: reference a token (custom CSS only)

Building something Fluent doesn't cover and need an exact value? **First** reach
for the Fluent `tokens` CSS variables (they resolve to _this_ theme inside the
provider):

```tsx
import { makeStyles, tokens } from "@fluentui/react-components";

const useStyles = makeStyles({
  card: {
    backgroundColor: tokens.colorNeutralBackground1,
    borderRadius: tokens.borderRadiusLarge,
    boxShadow: tokens.shadow8,
  },
});
```

Only drop to the raw catalogue when Fluent exposes no matching token:

```ts
import { copilotStudioTokens } from "@copilotstudio/theme";

copilotStudioTokens.brand[80]; // '#4858EB' — primary
copilotStudioTokens.color.brandPrimary; // semantic alias for the same
copilotStudioTokens.radius.large; // '16px'
copilotStudioTokens.shadow.overlay; // elevation-16 shadow
```

`copilotStudioTokens` is `as const`, so every path is fully typed and
autocompletes.

## The two-tier model, in one sentence

> Use Fluent components → the theme styles them. Write custom CSS → use Fluent
> `tokens`. Fluent has no token for it → use `copilotStudioTokens`. **Never**
> hardcode a color, radius, or shadow.

## What ships

| Export                                 | Type                            | Use for                         |
| -------------------------------------- | ------------------------------- | ------------------------------- |
| `copilotStudioTheme`                   | `{ light, dark, highContrast }` | `FluentProvider theme={…}`      |
| `createCopilotStudioLightTheme()` etc. | `() => Theme`                   | Factory form (compose/override) |
| `copilotStudioTokens`                  | `const` token catalogue         | Raw values for custom CSS       |
| `copilotStudioBrand`                   | `BrandVariants`                 | The brand ramp (advanced)       |
| `COPILOT_STUDIO_FONT_FAMILY`           | `string`                        | `fontFamilyBase`                |

## Develop

```bash
pnpm install
pnpm run storybook   # browse the token gallery + themed components (Light/Dark/HC)
pnpm run build       # emit dist/ (JS + .d.ts)
pnpm test            # unit tests (theme/token sync guards)
pnpm run check       # format + lint + typecheck
```

Storybook has three sections: **Introduction**, **Design Tokens** (the full
catalogue), and **Components** (stock Fluent components under the theme, plus a
token-driven custom surface). Toggle Light / Dark / High Contrast in the toolbar.

## For the design team (owners)

You own the values. The two files that matter:

- `src/theme.ts` — the Fluent theme overrides (brand mapping, neutrals, status,
  radii, shadows) for light / dark / high-contrast.
- `src/tokens.ts` — the raw token catalogue consumers reference in custom CSS.

To ship a change: edit those, keep the token/theme sync test green (`pnpm test`),
bump `version` in `package.json`, and republish (see `PUBLISHING.md`). Consumers
pick it up with a normal `pnpm update`.

## Publishing

See [`PUBLISHING.md`](./PUBLISHING.md).
