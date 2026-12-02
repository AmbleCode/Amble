'use strict';
function deny(code) {
  throw new Error(code);
}
// Keep this equal to the policy entry's inspection cap. Node traversal stays bounded
// by nodeLimit, so a larger input cannot translate into unbounded AST work.
const MAX_BYTES = 64 * 1024 ** 2;
function nodeLimit(length) {
  return Math.min(16 * 1024 ** 2, length * 8 + 4096);
}
function inspectAst(ast, text, flavor) {
  if (Buffer.byteLength(text) > MAX_BYTES) deny('SOURCE_MAP_INPUT_LIMIT');
  const program = flavor === 'babel' ? ast?.program : ast;
  if (
    program?.type !== 'Program' ||
    !Array.isArray(program.body) ||
    !Array.isArray(ast.comments) ||
    ast.errors?.length ||
    ast.tokens !== undefined
  )
    deny('SOURCE_MAP_PARSER_SHAPE');
  function range(node) {
    const selected = flavor === 'babel' ? [node.start, node.end] : node.range;
    if (
      !Array.isArray(selected) ||
      selected.length !== 2 ||
      !selected.every(Number.isInteger) ||
      selected[0] < 0 ||
      selected[1] < selected[0] ||
      selected[1] > text.length
    )
      deny('SOURCE_MAP_PARSER_RANGE');
    return selected;
  }
  range(program);
  const comments = ast.comments.map((c) => {
    const [start, end] = range(c),
      block = flavor === 'babel' ? c.type === 'CommentBlock' : c.type === 'Block';
    if (
      !['CommentBlock', 'CommentLine', 'Block', 'Line'].includes(c.type) ||
      typeof c.value !== 'string' ||
      text.slice(start, end) !== (block ? '/*' + c.value + '*/' : '//' + c.value)
    )
      deny('SOURCE_MAP_PARSER_COMMENT');
    return { block, value: c.value, start, end };
  });
  if (!program.body.length) {
    const spans = comments.map((c) => [c.start, c.end]);
    if (flavor === 'babel') {
      if (!Array.isArray(program.directives)) deny('SOURCE_MAP_PARSER_SHAPE');
      for (const directive of program.directives) {
        if (directive.type !== 'Directive' || directive.value?.type !== 'DirectiveLiteral')
          deny('SOURCE_MAP_PARSER_SHAPE');
        const span = range(directive),
          valueRange = range(directive.value);
        if (valueRange[0] < span[0] || valueRange[1] > span[1]) deny('SOURCE_MAP_PARSER_RANGE');
        spans.push(span);
      }
    }
    if (program.interpreter) spans.push(range(program.interpreter));
    spans.sort((a, b) => a[0] - b[0]);
    let pos = 0;
    for (const [a, b] of spans) {
      if (!/^\s*$/u.test(text.slice(pos, a))) deny('SOURCE_MAP_PARSER_COVERAGE');
      pos = b;
    }
    if (!/^\s*$/u.test(text.slice(pos))) deny('SOURCE_MAP_PARSER_COVERAGE');
  }
  const literals = [],
    stack = [{ node: program, parent: null }],
    limit = nodeLimit(text.length);
  let nodes = 0;
  while (stack.length) {
    const { node, parent } = stack.pop();
    if (!node || typeof node !== 'object') continue;
    if (++nodes > limit) deny('SOURCE_MAP_STRUCTURE_LIMIT');
    if (typeof node.type === 'string') range(node);
    let value,
      asset = false;
    if (
      ['StringLiteral', 'DirectiveLiteral', 'StringLiteralTypeAnnotation'].includes(node.type) &&
      typeof node.value !== 'string'
    )
      deny('SOURCE_MAP_PARSER_VALUE');
    if (
      ['Literal', 'StringLiteral', 'DirectiveLiteral', 'StringLiteralTypeAnnotation'].includes(
        node.type,
      ) &&
      typeof node.value === 'string'
    ) {
      if (flavor === 'babel' && node.type === 'DirectiveLiteral') {
        const [start, end] = range(node);
        if (
          typeof node.extra?.expressionValue !== 'string' ||
          node.extra.raw !== text.slice(start, end) ||
          node.extra.rawValue !== node.value
        )
          deny('SOURCE_MAP_PARSER_VALUE');
        value = node.extra.expressionValue;
      } else value = node.value;
      asset = parent?.type === 'JSXAttribute' || node.type === 'StringLiteralTypeAnnotation';
    } else if ((node.type === 'Literal' && node.regex) || node.type === 'RegExpLiteral')
      value = null;
    else if (node.type === 'JSXText') {
      if (typeof node.value !== 'string') deny('SOURCE_MAP_PARSER_VALUE');
      value = node.value;
      asset = true;
    } else if (node.type === 'TemplateElement') {
      if (typeof node.value?.cooked !== 'string') deny('SOURCE_MAP_PARSER_VALUE');
      value = node.value.cooked;
    }
    if (value !== undefined) {
      const [start, end] = range(node);
      literals.push({ value, start, end, javascriptLiteral: !asset });
    }
    for (const [key, child] of Object.entries(node)) {
      if (
        [
          'tokens',
          'comments',
          'loc',
          'range',
          'start',
          'end',
          'parent',
          'interpreter',
          'extra',
          'leadingComments',
          'trailingComments',
          'innerComments',
        ].includes(key)
      )
        continue;
      if (Array.isArray(child)) for (const item of child) stack.push({ node: item, parent: node });
      else if (child && typeof child === 'object') stack.push({ node: child, parent: node });
    }
  }
  return {
    comments,
    literals,
    coveredThrough: text.length,
    eof: true,
    coverage: 'qualified-strict-whole-original-parse',
    nodes,
    nodeLimit: limit,
  };
}
module.exports = { inspectAst, nodeLimit, MAX_BYTES };
