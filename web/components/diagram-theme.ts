/** Màu cho Mermaid. Bo góc, đổ bóng, độ dày nét nằm ở globals.css (mục sơ đồ). */
export function diagramTheme(dark: boolean, fontFamily: string) {
  const c = dark
    ? { node: '#23243f', border: '#8183f4', text: '#e8eaf6', line: '#8b91b3', group: '#171a26', groupBorder: '#353a50', label: '#151821', alt: '#1b2f33', altBorder: '#2dd4bf', note: '#332b16', noteBorder: '#d9a520' }
    : { node: '#eef0ff', border: '#8b8cf0', text: '#1e2140', line: '#8389ab', group: '#f8f9fc', groupBorder: '#d9dcea', label: '#ffffff', alt: '#e6fbf6', altBorder: '#2bb8a3', note: '#fff6db', noteBorder: '#e8b931' };

  return {
    theme: 'base' as const,
    fontFamily,
    flowchart: { curve: 'basis' as const, padding: 18, nodeSpacing: 46, rankSpacing: 58 },
    sequence: { mirrorActors: false, actorMargin: 60, messageMargin: 42, boxMargin: 12 },
    themeVariables: {
      darkMode: dark, fontFamily, fontSize: '14px', background: 'transparent',
      primaryColor: c.node, primaryBorderColor: c.border, primaryTextColor: c.text,
      secondaryColor: c.alt, secondaryBorderColor: c.altBorder, secondaryTextColor: c.text,
      tertiaryColor: c.group, tertiaryBorderColor: c.groupBorder, tertiaryTextColor: c.text,
      lineColor: c.line, textColor: c.text,
      clusterBkg: c.group, clusterBorder: c.groupBorder,
      edgeLabelBackground: c.label,
      actorBkg: c.node, actorBorder: c.border, actorTextColor: c.text, actorLineColor: c.groupBorder,
      signalColor: c.line, signalTextColor: c.text,
      noteBkgColor: c.note, noteBorderColor: c.noteBorder, noteTextColor: c.text,
      activationBkgColor: c.alt, activationBorderColor: c.altBorder,
    },
  };
}
