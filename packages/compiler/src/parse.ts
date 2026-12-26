/**
 * Parse a source string as an ESM module and return an AST representation
 *
 * We use recast because:
 *   a) untouched parts of the AST will preserve formatting on serialisation
 *   b) it's very friendly towards source mapping
 *
 * One observation is that the returned tree is significantly bigger because line
 * and token info is duplicated to every single node
 */
import recast from 'recast';
import * as acorn from 'acorn';
import { namedTypes } from 'ast-types';

import { heap } from './util';

import type { Logger } from '@openfn/logger';

type Options = {
  /** Name of the source job (no file extension). This triggers source map generation */
  name?: string;
  trace?: boolean;
  logger?: Logger;
};

export default function parse(
  source: string,
  options: Options = {}
): namedTypes.File {
  // This is copied from v1 but I am unsure the use-case
  const escaped = source.replace(/\ $/, '');

  if (options.trace) {
    heap('pre acorn parse', options.logger);
  }

  const ast = recast.parse(escaped, {
    sourceFileName: options.name && `${options.name}.js`,
    tolerant: true,
    range: true,
    parser: {
      parse: (source: string) => {
        const tokens: acorn.Token[] = [];
        const ast = acorn.parse(source, {
          sourceType: 'module',
          ecmaVersion: 'latest',
          allowHashBang: true,
          locations: true,
          onToken: source.includes('_') ? tokens : undefined,
        });

        // Recast falls back to Esprima, which cannot tokenize numeric separators.
        // Keep its usual token format for sources that do not use separators.
        const hasSeparators = tokens.some(
          (token) =>
            token.type === acorn.tokTypes.num &&
            source.slice(token.start, token.end).includes('_')
        );
        if (hasSeparators) {
          tokens.pop(); // Acorn includes an end-of-file token.
          return Object.assign(ast, { tokens });
        }
        return ast;
      },
    },
  });

  if (options.trace) {
    heap('post acorn parse', options.logger);
  }

  // Recast with Acorn doesn't have an initial errors array
  if (!ast.program.errors) {
    ast.program.errors = [];
  }

  return ast;
}

// Simplified parse with no location info
export const simpleParse = (source: string) =>
  acorn.parse(source, {
    sourceType: 'module',
    ecmaVersion: 10,
    locations: false,
  });
