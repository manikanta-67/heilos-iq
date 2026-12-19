#!/usr/bin/env node
'use strict'

/** Static safety net for user-facing React interactions and native controls. */
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

const root = path.resolve(__dirname, '..')
const roots = ['app', 'components']
const files = []
const errors = []
const stats = { eventHandlers: 0, buttons: 0, labelledButtons: 0, formFields: 0, labelledFormFields: 0, forms: 0, submittedForms: 0, anchors: 0 }

function walk(directory) {
  if (!fs.existsSync(directory)) return
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name)
    if (entry.isDirectory()) walk(file)
    else if (/\.tsx?$/.test(entry.name)) files.push(file)
  }
}
roots.forEach((directory) => walk(path.join(root, directory)))

const isEmptyStatement = (statement) => ts.isEmptyStatement(statement)
function isNoOpExpression(expression) {
  if (!expression) return true
  if (expression.kind === ts.SyntaxKind.NullKeyword || expression.kind === ts.SyntaxKind.FalseKeyword) return true
  if (ts.isIdentifier(expression) && expression.text === 'undefined') return true
  if (ts.isVoidExpression(expression)) return isNoOpExpression(expression.expression)
  if (ts.isParenthesizedExpression(expression)) return isNoOpExpression(expression.expression)
  if (ts.isAsExpression(expression) || ts.isTypeAssertionExpression(expression) || ts.isSatisfiesExpression(expression)) return isNoOpExpression(expression.expression)
  return false
}
function isNoOpFunction(node) {
  if (!node || !(ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isFunctionDeclaration(node))) return false
  if (ts.isBlock(node.body)) {
    return node.body.statements.every((statement) => isEmptyStatement(statement)
      || (ts.isReturnStatement(statement) && isNoOpExpression(statement.expression)))
  }
  return isNoOpExpression(node.body)
}
function hasAttribute(node, name) {
  return node.attributes.properties.some((attribute) => ts.isJsxAttribute(attribute) && attribute.name.getText() === name)
}
function hasNonEmptyAttribute(node, name) {
  const attribute = node.attributes.properties.find((item) => ts.isJsxAttribute(item) && item.name.getText() === name)
  if (!attribute || !attribute.initializer) return false
  if (ts.isStringLiteral(attribute.initializer)) return Boolean(attribute.initializer.text.trim())
  return ts.isJsxExpression(attribute.initializer) && Boolean(attribute.initializer.expression)
}
function attributeValue(node, name) {
  const attribute = node.attributes.properties.find((item) => ts.isJsxAttribute(item) && item.name.getText() === name)
  if (!attribute || !attribute.initializer) return null
  if (ts.isStringLiteral(attribute.initializer)) return attribute.initializer.text
  if (ts.isJsxExpression(attribute.initializer)) {
    const expression = attribute.initializer.expression
    if (expression && (ts.isStringLiteral(expression) || ts.isNoSubstitutionTemplateLiteral(expression))) return expression.text
  }
  return null
}
function hasText(node) {
  if (!node) return false
  if (ts.isJsxText(node)) return Boolean(node.text.trim())
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return Boolean(node.text.trim())
  if (ts.isJsxExpression(node)) {
    const exp = node.expression
    if (!exp) return false
    if (ts.isStringLiteral(exp) || ts.isNoSubstitutionTemplateLiteral(exp)) return Boolean(exp.text.trim())
    if (ts.isConditionalExpression(exp)) return hasText(exp.whenTrue) || hasText(exp.whenFalse)
    if (ts.isBinaryExpression(exp) && exp.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) return hasText(exp.right)
    if (exp.kind === ts.SyntaxKind.NullKeyword || exp.kind === ts.SyntaxKind.FalseKeyword) return false
    return true
  }
  if (ts.isJsxElement(node)) return node.children.some(hasText)
  if (ts.isJsxFragment(node)) return node.children.some(hasText)
  if (ts.isJsxSelfClosingElement(node)) return hasNonEmptyAttribute(node, 'aria-label') || hasNonEmptyAttribute(node, 'title')
  return false
}
function location(ast, file, node) {
  const line = ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1
  return `${path.relative(root, file)}:${line}`
}
function findParentLabel(node) {
  let current = node.parent
  while (current) {
    if (ts.isJsxElement(current) && (current.openingElement.tagName.getText() === 'label' || (current.openingElement.tagName.getText() === 'Field' && hasNonEmptyAttribute(current.openingElement, 'label')))) return true
    if (ts.isJsxSelfClosingElement(current) && current.tagName.getText() === 'label') return true
    if (ts.isJsxElement(current) && current.openingElement.tagName.getText() === 'form') break
    current = current.parent
  }
  return false
}

for (const file of files) {
  const source = fs.readFileSync(file, 'utf8')
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const noOpNames = new Set()
  function collectNoOps(node) {
    if (ts.isFunctionDeclaration(node) && node.name && isNoOpFunction(node)) noOpNames.add(node.name.text)
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && isNoOpFunction(node.initializer)) noOpNames.add(node.name.text)
    ts.forEachChild(node, collectNoOps)
  }
  collectNoOps(ast)

  function inspect(node) {
    if (ts.isJsxAttribute(node) && /^on[A-Z]/.test(node.name.getText(ast))) {
      stats.eventHandlers += 1
      const name = node.name.getText(ast)
      const init = node.initializer
      if (!init || !ts.isJsxExpression(init) || !init.expression) {
        if (init && (ts.isStringLiteral(init) || ts.isJsxExpression(init))) errors.push(`${location(ast, file, node)}: ${name} has no callable handler expression`)
      } else {
        const expression = init.expression
        const noop = isNoOpFunction(expression) || isNoOpExpression(expression)
          || (ts.isIdentifier(expression) && noOpNames.has(expression.text))
        if (noop) errors.push(`${location(ast, file, node)}: ${name} is wired to a no-op handler`)
      }
    }

    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(ast)
      if (tag === 'form') {
        stats.forms += 1
        if (hasNonEmptyAttribute(node, 'onSubmit')) stats.submittedForms += 1
        else errors.push(`${location(ast, file, node)}: form has no explicit onSubmit handler`)
      }
      if (tag === 'button') {
        stats.buttons += 1
        const accessibleName = ['aria-label', 'aria-labelledby', 'title'].some((name) => hasNonEmptyAttribute(node, name))
          || (ts.isJsxOpeningElement(node) && node.parent && ts.isJsxElement(node.parent) && node.parent.children.some(hasText))
        if (accessibleName) stats.labelledButtons += 1
        else errors.push(`${location(ast, file, node)}: button has no statically detectable accessible name`)
      }
      if (['input', 'select', 'textarea'].includes(tag)) {
        const type = attributeValue(node, 'type')
        if (!(tag === 'input' && type === 'hidden')) {
          stats.formFields += 1
          const named = ['aria-label', 'aria-labelledby', 'title'].some((name) => hasNonEmptyAttribute(node, name))
            || (Boolean(attributeValue(node, 'id')) && findLabelFor(ast, file, node, attributeValue(node, 'id')))
            || findParentLabel(node)
          if (named) stats.labelledFormFields += 1
          else errors.push(`${location(ast, file, node)}: ${tag} has no associated label or accessible name`)
        }
      }
      if (tag === 'a') {
        stats.anchors += 1
        const href = attributeValue(node, 'href')
        if (!hasAttribute(node, 'href')) errors.push(`${location(ast, file, node)}: anchor is missing href`)
        else if (href && (href.trim() === '#' || /^javascript:/i.test(href.trim()))) errors.push(`${location(ast, file, node)}: unsafe or placeholder href "${href}"`)
        const target = attributeValue(node, 'target')
        const rel = attributeValue(node, 'rel') ?? ''
        if (target === '_blank' && !/(?:^|\s)noopener(?:\s|$)/.test(rel)) errors.push(`${location(ast, file, node)}: target=_blank must include rel=noopener`)
      }
    }
    ts.forEachChild(node, inspect)
  }
  function findLabelFor(currentAst, currentFile, field, id) {
    let found = false
    function search(node) {
      if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText(currentAst) === 'label' && attributeValue(node, 'htmlFor') === id) found = true
      if (!found) ts.forEachChild(node, search)
    }
    search(currentAst)
    return found
  }
  inspect(ast)
}

console.log(`Interactive source scan: ${files.length} TS/TSX files, ${stats.eventHandlers} event handlers, ${stats.buttons} buttons, ${stats.formFields} native form fields, ${stats.forms} forms, ${stats.anchors} anchors.`)
console.log(`Accessible names: ${stats.labelledButtons}/${stats.buttons} buttons, ${stats.labelledFormFields}/${stats.formFields} form fields; submit handlers: ${stats.submittedForms}/${stats.forms} forms.`)
console.log(`Interaction defects: ${errors.length}`)
if (errors.length) {
  errors.forEach((error) => console.error(`- ${error}`))
  process.exit(1)
}
console.log('No empty/no-op event callbacks, unnamed buttons or unlabeled native form fields detected; no placeholder or unsafe anchor targets found.')
