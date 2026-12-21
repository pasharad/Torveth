/** Tailwind preset proposal for the Torveth QA workspace.
 * Values are CSS variables defined in docs/handoff/tokens.css so runtime theming
 * (and a future dark mode decision) is a token change, not a component rewrite.
 * There is no frontend in this repository yet; this file is a handoff artifact.
 */
/** @type {import('tailwindcss').Config} */
module.exports = {
  theme: {
    extend: {
      colors: {
        canvas: "var(--color-canvas)",
        navigation: {
          DEFAULT: "var(--color-navigation)",
          accent: "var(--color-navigation-accent)",
          foreground: "var(--color-on-navigation)",
        },
        surface: {
          DEFAULT: "var(--color-surface)",
          muted: "var(--color-surface-muted)",
          subtle: "var(--color-surface-subtle)",
        },
        border: "var(--color-border)",
        text: {
          primary: "var(--color-text-primary)",
          heading: "var(--color-text-heading)",
          muted: "var(--color-text-muted)",
        },
        action: {
          primary: "var(--color-action-primary)",
          "on-primary": "var(--color-on-action)",
        },
        selected: {
          DEFAULT: "var(--color-selected)",
          foreground: "var(--color-on-selected)",
        },
        status: {
          success: "var(--color-success-surface)",
          "success-text": "var(--color-success-text)",
          "success-subtle": "var(--color-success-subtle)",
          error: "var(--color-error-surface)",
          "error-text": "var(--color-error-text)",
          warning: "var(--color-warning-surface)",
          "warning-text": "var(--color-warning-text)",
          neutral: "var(--color-neutral-surface)",
          "neutral-text": "var(--color-neutral-text)",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
      },
      fontSize: {
        display: ["42px", { lineHeight: "56px", fontWeight: "700" }],
        "page-title": ["32px", { lineHeight: "43px", fontWeight: "700" }],
        "panel-title": ["28px", { lineHeight: "37px", fontWeight: "700" }],
        "mobile-title": ["27px", { lineHeight: "36px", fontWeight: "700" }],
        "section-title": ["24px", { lineHeight: "32px", fontWeight: "700" }],
        brand: ["22px", { lineHeight: "30px", fontWeight: "700" }],
        "brand-compact": ["18px", { lineHeight: "24px", fontWeight: "700" }],
        "subsection-title": ["20px", { lineHeight: "27px", fontWeight: "700" }],
        "card-title": ["19px", { lineHeight: "26px", fontWeight: "700" }],
        subheading: ["16px", { lineHeight: "22px", fontWeight: "700" }],
        body: ["15px", { lineHeight: "20px", fontWeight: "400" }],
        "body-strong": ["15px", { lineHeight: "20px", fontWeight: "600" }],
        "body-sm": ["14px", { lineHeight: "19px", fontWeight: "400" }],
        "body-sm-strong": ["14px", { lineHeight: "19px", fontWeight: "600" }],
        label: ["13px", { lineHeight: "18px", fontWeight: "500" }],
        caption: ["13px", { lineHeight: "18px", fontWeight: "400" }],
        overline: ["12px", { lineHeight: "16px", fontWeight: "700" }],
        micro: ["11px", { lineHeight: "15px", fontWeight: "700" }],
      },
      borderRadius: {
        pill: "var(--radius-pill)",
        control: "var(--radius-control)",
        button: "var(--radius-button)",
        callout: "var(--radius-callout)",
        card: "var(--radius-card)",
        panel: "var(--radius-panel)",
        dialog: "var(--radius-dialog)",
      },
      spacing: {
        1: "var(--space-1)",
        2: "var(--space-2)",
        3: "var(--space-3)",
        4: "var(--space-4)",
        5: "var(--space-5)",
        6: "var(--space-6)",
        8: "var(--space-8)",
        10: "var(--space-10)",
      },
      boxShadow: {
        none: "none",
      },
    },
  },
};
