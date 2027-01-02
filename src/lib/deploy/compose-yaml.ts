import { Document, parse, visit } from 'yaml'

/**
 * Compose reads YAML 1.1, where an unquoted `1_000`, `010` or `2024-01-01` is no
 * text: a password like that would arrive as something else. Ambiguous texts are
 * quoted, values of variables always.
 */
const YAML_1_1 = { version: '1.1' } as const

export const parseCompose = (yaml: string): unknown => parse(yaml, YAML_1_1)

export function stringifyCompose(compose: unknown): string {
  const doc = new Document(compose, YAML_1_1)
  visit(doc, {
    Pair(_key, pair) {
      if ((pair.key as { value?: unknown } | null)?.value !== 'environment') return
      visit(pair.value as never, {
        Scalar(key, node) {
          if (key === 'value' && typeof node.value === 'string') node.type = 'QUOTE_DOUBLE'
        },
      })
    },
  })
  return doc.toString({ lineWidth: 0 })
}
