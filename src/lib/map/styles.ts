// Preserve original document strings; only the renderer rejects external paints.
export function safePaint(value:string,fallback='#353F39'):string {
 return /^(?:#[\da-f]{3,8}|[a-z]+|(?:rgb|rgba|hsl|hsla|oklch|oklab|lab|lch)\([\d.,%\s+\/-]*\))$/i.test(value)?value:fallback;
}
