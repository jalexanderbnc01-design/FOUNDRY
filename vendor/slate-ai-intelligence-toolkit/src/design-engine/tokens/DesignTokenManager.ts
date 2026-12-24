import { DesignTokens, DesignStyle, DesignNode, ViewportPreset } from '../types';

export const DEFAULT_DESIGN_TOKENS: DesignTokens = {
  colors: {
    'bg-canvas': '#121214',
    'bg-surface': '#18181b',
    'bg-elevated': '#202024',
    'border-subtle': '#27272a',
    'border-strong': '#3f3f46',
    'text-primary': '#f4f4f5',
    'text-secondary': '#a1a1aa',
    'text-muted': '#71717a',
    'accent-amber': '#f59e0b',
    'accent-amber-soft': 'rgba(245, 158, 11, 0.14)',
    'semantic-success': '#10b981',
    'semantic-warning': '#f59e0b',
    'semantic-danger': '#ef4444',
  },
  typography: {
    'display-xl': {
      fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
      fontSize: '32px',
      fontWeight: '700',
      lineHeight: '1.15',
    },
    'heading-lg': {
      fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
      fontSize: '20px',
      fontWeight: '600',
      lineHeight: '1.25',
    },
    'heading-md': {
      fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
      fontSize: '15px',
      fontWeight: '600',
      lineHeight: '1.35',
    },
    'body-base': {
      fontFamily: '"DM Sans", system-ui, sans-serif',
      fontSize: '13px',
      fontWeight: '400',
      lineHeight: '1.5',
    },
    'mono-data': {
      fontFamily: '"JetBrains Mono", ui-monospace, monospace',
      fontSize: '12px',
      fontWeight: '500',
      lineHeight: '1.4',
    },
  },
  spacing: {
    'space-xs': '4px',
    'space-sm': '8px',
    'space-md': '16px',
    'space-lg': '24px',
    'space-xl': '32px',
  },
  dimensions: {
    'sidebar-w': '240px',
    'topbar-h': '52px',
    'container-max': '1200px',
    'card-min-h': '110px',
  },
  borders: {
    'radius-none': '0px',
    'radius-sm': '3px',
    'radius-md': '6px',
    'width-hairline': '1px',
  },
  shadows: {
    'shadow-none': 'none',
    'shadow-panel': '0 4px 16px rgba(0, 0, 0, 0.36)',
    'shadow-focus': '0 0 0 2px rgba(245, 158, 11, 0.35)',
  },
  breakpoints: {
    desktop: 1280,
    tablet: 768,
    mobile: 375,
    slide: 960,
  },
  animations: {
    'ease-ui': 'all 160ms cubic-bezier(0.16, 1, 0.3, 1)',
    'ease-panel': 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1)',
  },
  componentVariants: {
    'button.primary': {
      backgroundColor: '#f59e0b',
      color: '#121214',
      borderColor: '#f59e0b',
      borderWidth: '1px',
      borderStyle: 'solid',
      borderRadius: '4px',
      fontWeight: '600',
    },
    'button.secondary': {
      backgroundColor: '#202024',
      color: '#f4f4f5',
      borderColor: '#3f3f46',
      borderWidth: '1px',
      borderStyle: 'solid',
      borderRadius: '4px',
      fontWeight: '500',
    },
    'button.ghost': {
      backgroundColor: 'transparent',
      color: '#a1a1aa',
      borderWidth: '1px',
      borderColor: 'transparent',
      borderStyle: 'solid',
      borderRadius: '4px',
    },
    'card.graphite': {
      backgroundColor: '#18181b',
      borderColor: '#27272a',
      borderWidth: '1px',
      borderStyle: 'solid',
      borderRadius: '4px',
      padding: '16px',
    },
  },
};

export class DesignTokenManager {
  /**
   * Resolves a token key (e.g., "colors.accent-amber" or "spacing.space-md") to its concrete value.
   */
  public static resolveTokenValue(tokens: DesignTokens, tokenPath?: string): string | undefined {
    if (!tokenPath) return undefined;
    const [group, key] = tokenPath.split('.');
    if (!group || !key) return undefined;

    if (group === 'colors') return tokens.colors[key];
    if (group === 'spacing') return tokens.spacing[key];
    if (group === 'dimensions') return tokens.dimensions[key];
    if (group === 'borders') return tokens.borders[key];
    if (group === 'shadows') return tokens.shadows[key];
    if (group === 'animations') return tokens.animations[key];
    if (group === 'typography') {
      const typo = tokens.typography[key];
      return typo ? typo.fontFamily : undefined;
    }
    return undefined;
  }

  /**
   * Computes final effective inline CSS style for a DesignNode after applying:
   * 1) Component variant baseline
   * 2) Base node styles
   * 3) Active responsive breakpoint override
   * 4) Linked global design tokens (live propagation)
   */
  public static resolveNodeStyle(
    node: DesignNode,
    tokens: DesignTokens,
    viewport: ViewportPreset
  ): DesignStyle {
    const variantKey =
      node.props.variant && node.props.variant !== 'default'
        ? `${node.type}.${node.props.variant}`
        : undefined;
    const variantStyle = variantKey ? tokens.componentVariants[variantKey] || {} : {};
    const responsiveStyle = node.responsiveOverrides?.[viewport] || {};

    const merged: DesignStyle = {
      ...variantStyle,
      ...node.style,
      ...responsiveStyle,
    };

    if (node.tokenBindings) {
      const bindings = node.tokenBindings;
      if (bindings.backgroundColor) {
        merged.backgroundColor = this.resolveTokenValue(tokens, bindings.backgroundColor) ?? merged.backgroundColor;
      }
      if (bindings.color) {
        merged.color = this.resolveTokenValue(tokens, bindings.color) ?? merged.color;
      }
      if (bindings.borderColor) {
        merged.borderColor = this.resolveTokenValue(tokens, bindings.borderColor) ?? merged.borderColor;
      }
      if (bindings.padding) {
        merged.padding = this.resolveTokenValue(tokens, bindings.padding) ?? merged.padding;
      }
      if (bindings.gap) {
        merged.gap = this.resolveTokenValue(tokens, bindings.gap) ?? merged.gap;
      }
      if (bindings.borderRadius) {
        merged.borderRadius = this.resolveTokenValue(tokens, bindings.borderRadius) ?? merged.borderRadius;
      }
      if (bindings.boxShadow) {
        merged.boxShadow = this.resolveTokenValue(tokens, bindings.boxShadow) ?? merged.boxShadow;
      }
      if (bindings.transition) {
        merged.transition = this.resolveTokenValue(tokens, bindings.transition) ?? merged.transition;
      }
      if (bindings.fontFamily) {
        const [, key] = bindings.fontFamily.split('.');
        const typo = tokens.typography[key];
        if (typo) {
          merged.fontFamily = typo.fontFamily;
          merged.fontSize = typo.fontSize;
          merged.fontWeight = typo.fontWeight;
          merged.lineHeight = typo.lineHeight;
        }
      }
    }

    return merged;
  }

  /**
   * Generates :root CSS custom properties stylesheet from DesignTokens.
   */
  public static toCSSVariables(tokens: DesignTokens): string {
    const lines: string[] = [':root {'];
    Object.entries(tokens.colors).forEach(([k, v]) => lines.push(`  --color-${k}: ${v};`));
    Object.entries(tokens.spacing).forEach(([k, v]) => lines.push(`  --${k}: ${v};`));
    Object.entries(tokens.dimensions).forEach(([k, v]) => lines.push(`  --dim-${k}: ${v};`));
    Object.entries(tokens.borders).forEach(([k, v]) => lines.push(`  --border-${k}: ${v};`));
    Object.entries(tokens.shadows).forEach(([k, v]) => lines.push(`  --${k}: ${v};`));
    Object.entries(tokens.animations).forEach(([k, v]) => lines.push(`  --anim-${k}: ${v};`));
    Object.entries(tokens.typography).forEach(([k, v]) => {
      lines.push(`  --font-${k}-family: ${v.fontFamily};`);
      lines.push(`  --font-${k}-size: ${v.fontSize};`);
      lines.push(`  --font-${k}-weight: ${v.fontWeight};`);
      lines.push(`  --font-${k}-lh: ${v.lineHeight};`);
    });
    lines.push('}');
    return lines.join('\n');
  }

  /**
   * Lists all available bindable token paths for inspector dropdowns.
   */
  public static listTokenOptions(tokens: DesignTokens, category: keyof DesignTokens): { label: string; path: string; value: string }[] {
    if (category === 'typography') {
      return Object.entries(tokens.typography).map(([k, v]) => ({
        label: `${k} (${v.fontSize})`,
        path: `typography.${k}`,
        value: v.fontFamily,
      }));
    }
    const group = tokens[category] as Record<string, string | number>;
    return Object.entries(group).map(([k, v]) => ({
      label: `${k} (${v})`,
      path: `${category}.${k}`,
      value: String(v),
    }));
  }
}
