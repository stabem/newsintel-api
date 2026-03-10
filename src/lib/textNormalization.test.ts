import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeBrokenUtf8Text } from './textNormalization';

test('normalizeBrokenUtf8Text corrige padrões comuns de mojibake', () => {
  assert.equal(normalizeBrokenUtf8Text('nÃ£o'), 'não');
  assert.equal(normalizeBrokenUtf8Text('Ã¡rvore'), 'árvore');
  assert.equal(normalizeBrokenUtf8Text('FranÃ§a e JoÃ£o'), 'França e João');
});

test('normalizeBrokenUtf8Text corrige resíduos com replacement char conhecidos', () => {
  assert.equal(normalizeBrokenUtf8Text('Jo�o da Silva publica análise na ter�a-feira'), 'João da Silva publica análise na terça-feira');
});

test('normalizeBrokenUtf8Text preserva texto já correto', () => {
  const original = 'Notícia sobre economia e inovação no Brasil';
  assert.equal(normalizeBrokenUtf8Text(original), original);
});
