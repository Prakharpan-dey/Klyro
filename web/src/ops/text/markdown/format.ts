export interface MarkdownStyle {
  /** leave line breaks in paragraphs, break them at a width, or join them */
  wrap: 'preserve' | 'always' | 'never'
  width: number
}

export async function formatMarkdown(
  text: string,
  { wrap, width }: MarkdownStyle,
): Promise<string> {
  const [{ format }, plugin] = await Promise.all([
    import('prettier/standalone'),
    import('prettier/plugins/markdown'),
  ])
  return format(text, {
    parser: 'markdown',
    plugins: [plugin],
    proseWrap: wrap,
    printWidth: width,
    // code in the text belongs to the text; changing it is not what was asked
    embeddedLanguageFormatting: 'off',
    endOfLine: 'auto',
  })
}
