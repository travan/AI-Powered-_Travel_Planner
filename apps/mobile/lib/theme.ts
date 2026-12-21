import { designTokens } from "@travel/design-tokens";

export const mobileTheme = {
  colors: {
    background: designTokens.colors.surface,
    surface: designTokens.colors.surfaceContainerLowest,
    surfaceMuted: designTokens.colors.surfaceContainerLow,
    surfaceHigh: designTokens.colors.surfaceContainerHigh,
    text: designTokens.colors.onSurface,
    textMuted: designTokens.colors.onSurfaceVariant,
    primary: designTokens.colors.primary,
    primaryContainer: designTokens.colors.primaryContainer,
    primaryStrong: designTokens.colors.primaryContainer,
    secondary: designTokens.colors.secondary,
    tertiary: designTokens.colors.tertiary,
    primaryFixed: designTokens.colors.primaryFixed,
    onPrimaryFixed: designTokens.colors.onPrimaryFixedVariant,
    onPrimary: designTokens.colors.onPrimary,
    outline: designTokens.colors.outlineVariant,
    outlineSoft: `${designTokens.colors.outlineVariant}33`,
    outlineMedium: `${designTokens.colors.outlineVariant}4D`,
    danger: designTokens.colors.error,
    errorContainer: designTokens.colors.errorContainer,
    onErrorContainer: designTokens.colors.onErrorContainer,
  },
  radius: designTokens.radius,
  spacing: designTokens.spacing,
} as const;
