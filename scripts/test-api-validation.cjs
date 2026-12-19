#!/usr/bin/env node
'use strict'
const assert = require('node:assert/strict')
const { parseOptionalEmail, parseOptionalPhone, parseEnumField, parseTimezoneField } = require('../lib/server/api-validation.mjs')
let checks = 0
function test(name, actual, expected) {
  assert.deepEqual(actual, expected, name)
  checks += 1
}

for (const absent of [undefined, null, '']) {
  test(`optional email empty ${String(absent)}`, parseOptionalEmail(absent), { valid: true, value: null })
  test(`optional phone empty ${String(absent)}`, parseOptionalPhone(absent), { valid: true, value: null })
}
test('email is trimmed and canonicalized', parseOptionalEmail('  PERSON@Example.COM '), { valid: true, value: 'person@example.com' })
test('malformed email rejected', parseOptionalEmail('not-an-email'), { valid: false, value: null })
test('email with consecutive local dots rejected', parseOptionalEmail('first..last@example.com'), { valid: false, value: null })
test('email with leading local dot rejected', parseOptionalEmail('.first@example.com'), { valid: false, value: null })
test('email with trailing local dot rejected', parseOptionalEmail('first.@example.com'), { valid: false, value: null })
test('email with malformed domain labels rejected', parseOptionalEmail('first@-example..com'), { valid: false, value: null })
test('email with domain trailing hyphen rejected', parseOptionalEmail('first@example-.com'), { valid: false, value: null })
test('email with IDN domain converted to ASCII', parseOptionalEmail('user@bücher.example'), { valid: true, value: 'user@xn--bcher-kva.example' })
test('email local part maximum enforced', parseOptionalEmail(`${'a'.repeat(65)}@example.com`), { valid: false, value: null })
test('whitespace email rejected', parseOptionalEmail('   '), { valid: false, value: null })
test('oversized email rejected', parseOptionalEmail(`${'a'.repeat(310)}@example.com`), { valid: false, value: null })
test('phone formatting preserved', parseOptionalPhone(' +91 (98765) 43210 '), { valid: true, value: '+91 (98765) 43210' })
test('phone needs meaningful digits', parseOptionalPhone('----'), { valid: false, value: null })
test('phone punctuation-only rejected', parseOptionalPhone('()---'), { valid: false, value: null })
test('phone oversized rejected', parseOptionalPhone(`+${'1'.repeat(48)}`), { valid: false, value: null })
for (const invalid of [0, false, {}, []]) {
  test(`email non-string rejected ${typeof invalid}`, parseOptionalEmail(invalid), { valid: false, value: null })
  test(`phone non-string rejected ${typeof invalid}`, parseOptionalPhone(invalid), { valid: false, value: null })
}
test('missing priority defaults', parseEnumField(undefined, ['low', 'normal', 'high', 'urgent'], 'normal'), { valid: true, value: 'normal' })
test('known priority accepted', parseEnumField('urgent', ['low', 'normal', 'high', 'urgent'], 'normal'), { valid: true, value: 'urgent' })
test('unknown priority rejected', parseEnumField('critical', ['low', 'normal', 'high', 'urgent'], 'normal'), { valid: false, value: null })
test('non-string priority rejected', parseEnumField(5, ['low', 'normal', 'high', 'urgent'], 'normal'), { valid: false, value: null })
test('null priority rejected', parseEnumField(null, ['low', 'normal', 'high', 'urgent'], 'normal'), { valid: false, value: null })
test('missing timezone defaults to UTC', parseTimezoneField(undefined), { valid: true, value: 'UTC' })
test('timezone whitespace normalized', parseTimezoneField(' Asia/Kolkata '), { valid: true, value: 'Asia/Kolkata' })
test('empty timezone rejected', parseTimezoneField('  '), { valid: false, value: null })
test('non-string timezone rejected', parseTimezoneField(0), { valid: false, value: null })
test('oversized timezone rejected', parseTimezoneField('x'.repeat(81)), { valid: false, value: null })

console.log(`API input validation tests passed: ${checks} cases covering optional contacts, malformed JSON types, enum defaults, and timezone bounds.`)
