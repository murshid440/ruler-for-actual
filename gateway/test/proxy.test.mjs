import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

test('setup quotes the deployed Caddyfile exactly',()=>{
  const read=path=>readFileSync(new URL(path,import.meta.url),'utf8')
  const section=read('../../docs/setup.md').split('### Configure the proxy\n')[1].split('\n### ')[0]
  const example=section.match(/^```caddyfile\n([\s\S]*?)^```$/m)
  assert.ok(example)
  assert.equal(example[1],read('../../deploy/Caddyfile'))
})
