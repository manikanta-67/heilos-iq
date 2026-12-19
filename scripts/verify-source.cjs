#!/usr/bin/env node
'use strict'

const fs = require('node:fs')
const path = require('node:path')
let ts
try {
  ts = require('typescript')
} catch {
  console.error('TypeScript is unavailable. Run pnpm install before this check.')
  process.exit(2)
}

const root = path.resolve(__dirname, '..')
const sourceRoots = ['app', 'components', 'lib', 'e2e']
const rootSourceFiles = ['proxy.ts']
const sourceExtensions = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs'])
const candidateExtensions = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.css', '.json', '/index.ts', '/index.tsx', '/index.js', '/index.jsx']
const files = []

function walk(directory) {
  if (!fs.existsSync(directory)) return
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name)
    if (entry.isDirectory()) walk(fullPath)
    else if (sourceExtensions.has(path.extname(entry.name))) files.push(fullPath)
  }
}

function resolveLocalImport(fromFile, specifier) {
  let base
  if (specifier.startsWith('@/')) base = path.join(root, specifier.slice(2))
  else if (specifier.startsWith('.')) base = path.resolve(path.dirname(fromFile), specifier)
  else return true
  return candidateExtensions.some((extension) => fs.existsSync(base + extension))
}

for (const sourceRoot of sourceRoots) walk(path.join(root, sourceRoot))
for (const relative of rootSourceFiles) {
  const fullPath = path.join(root, relative)
  if (fs.existsSync(fullPath)) files.push(fullPath)
}
const syntaxFailures = []
const unresolvedImports = []
const missingNamedExports = []
const buttonFailures = []
const emptyHandlers = []
let buttonCount = 0

function resolveLocalImportPath(fromFile, specifier) {
  let base
  if (specifier.startsWith('@/')) base = path.join(root, specifier.slice(2))
  else if (specifier.startsWith('.')) base = path.resolve(path.dirname(fromFile), specifier)
  else return null
  for (const extension of candidateExtensions) {
    const candidate = base + extension
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate
  }
  return null
}

const exportedNameCache = new Map()
function getExportedNames(targetFile) {
  if (exportedNameCache.has(targetFile)) return exportedNameCache.get(targetFile)
  const source = fs.readFileSync(targetFile, 'utf8')
  const ast = ts.createSourceFile(targetFile, source, ts.ScriptTarget.Latest, true)
  const names = new Set()
  for (const statement of ast.statements) {
    const hasExport = (node) => Boolean(node.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword))
    if (hasExport(statement)) {
      if (statement.name?.text) names.add(statement.name.text)
      if (ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList.declarations) {
          if (ts.isIdentifier(declaration.name)) names.add(declaration.name.text)
        }
      }
      if (statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword)) names.add('default')
    }
    if (ts.isExportDeclaration(statement) && statement.exportClause && ts.isNamedExports(statement.exportClause)) {
      for (const element of statement.exportClause.elements) names.add(element.name.text)
    }
  }
  exportedNameCache.set(targetFile, names)
  return names
}

for (const file of files) {
  const source = fs.readFileSync(file, 'utf8')
  const extension = path.extname(file)
  if (extension === '.ts' || extension === '.tsx') {
    const result = ts.transpileModule(source, {
      fileName: file,
      reportDiagnostics: true,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.ReactJSX,
        strict: true,
      },
    })
    for (const diagnostic of result.diagnostics || []) {
      if (diagnostic.category === ts.DiagnosticCategory.Error) {
        syntaxFailures.push(`${path.relative(root, file)}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')}`)
      }
    }
  } else if (extension === '.mjs' || extension === '.js') {
    // JavaScript assets/config are checked by Node's parser below when invoked separately.
  }

  if (extension === '.ts' || extension === '.tsx') {
    const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true)
    function inspectNode(node) {
      if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText(ast) === 'button') {
        buttonCount += 1
        const attributes = node.attributes.properties
        const hasAttribute = (name) => attributes.some((attribute) => ts.isJsxAttribute(attribute) && attribute.name.getText(ast) === name)
        const typeAttribute = attributes.find((attribute) => ts.isJsxAttribute(attribute) && attribute.name.getText(ast) === 'type')
        const isSubmit = Boolean(typeAttribute?.initializer && typeAttribute.initializer.getText(ast).includes('submit'))
        const hasAction = hasAttribute('onClick') || hasAttribute('onSubmit') || isSubmit || hasAttribute('disabled')
        const location = `${path.relative(root, file)}:${ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1}`
        if (!typeAttribute) buttonFailures.push(`${location}: button is missing an explicit type attribute`)
        if (!hasAction) buttonFailures.push(`${location}: button has no action, submit type or disabled state`)
      }
      if (ts.isJsxAttribute(node) && ['onClick', 'onSubmit', 'onChange', 'onKeyDown'].includes(node.name.getText(ast)) && node.initializer && ts.isJsxExpression(node.initializer)) {
        const expression = node.initializer.expression
        if (expression && ts.isArrowFunction(expression) && ts.isBlock(expression.body) && expression.body.statements.length === 0) {
          emptyHandlers.push(`${path.relative(root, file)}:${ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1}: ${node.name.getText(ast)} handler is empty`)
        }
      }
      ts.forEachChild(node, inspectNode)
    }
    inspectNode(ast)

    for (const statement of ast.statements) {
      const moduleSpecifier = statement.moduleSpecifier
      if ((ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) && moduleSpecifier && ts.isStringLiteral(moduleSpecifier)) {
        if (!resolveLocalImport(file, moduleSpecifier.text)) {
          unresolvedImports.push(`${path.relative(root, file)} -> ${moduleSpecifier.text}`)
        } else if (ts.isImportDeclaration(statement) && statement.importClause?.namedBindings && ts.isNamedImports(statement.importClause.namedBindings)) {
          const target = resolveLocalImportPath(file, moduleSpecifier.text)
          if (target) {
            const exportedNames = getExportedNames(target)
            for (const element of statement.importClause.namedBindings.elements) {
              const importedName = (element.propertyName ?? element.name).text
              if (!exportedNames.has(importedName)) {
                missingNamedExports.push(`${path.relative(root, file)} imports missing export "${importedName}" from ${moduleSpecifier.text}`)
              }
            }
          }
        }
      }
    }
  }
}

console.log(`Scanned ${files.length} source files under app/, components/, lib/, e2e/ and root-level proxy.ts.`)
console.log(`TypeScript/TSX syntax diagnostics: ${syntaxFailures.length}`)
console.log(`Unresolved local imports: ${unresolvedImports.length}`)
console.log(`Missing named exports: ${missingNamedExports.length}`)
console.log(`Empty event handlers: ${emptyHandlers.length}`)
console.log(`Button controls inspected: ${buttonCount}`)
console.log(`Button accessibility/action issues: ${buttonFailures.length}`)
for (const failure of [...syntaxFailures, ...unresolvedImports, ...missingNamedExports, ...emptyHandlers, ...buttonFailures]) console.error(`- ${failure}`)
if (syntaxFailures.length || unresolvedImports.length || missingNamedExports.length || emptyHandlers.length || buttonFailures.length) process.exit(1)
console.log('Source syntax, local imports and button action/type checks passed. This is not a semantic TypeScript typecheck.')
