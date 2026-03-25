import assert from 'node:assert/strict';
import test from 'node:test';
import { finalPassPtBrTextCleanup, normalizeBrokenUtf8Text } from './textNormalization';

test('normalizeBrokenUtf8Text fixes common mojibake patterns', () => {
  assert.equal(normalizeBrokenUtf8Text('nÃ£o'), 'não');
  assert.equal(normalizeBrokenUtf8Text('Ã¡rvore'), 'árvore');
  assert.equal(normalizeBrokenUtf8Text('FranÃ§a e JoÃ£o'), 'França e João');
});

test('normalizeBrokenUtf8Text fixes known replacement char residues', () => {
  assert.equal(
    normalizeBrokenUtf8Text('Jo�o da Silva publica análise na ter�a-feira'),
    'João da Silva publica análise na terça-feira',
  );
});

test('normalizeBrokenUtf8Text preserves already correct text', () => {
  const original = 'Notícia sobre economia e inovação no Brasil';
  assert.equal(normalizeBrokenUtf8Text(original), original);
});

test('finalPassPtBrTextCleanup fixes replacement char residues without degrading correct text', () => {
  assert.equal(
    finalPassPtBrTextCleanup('S�o Paulo lidera an�lise de inova��o e sa�de pública'),
    'São Paulo lidera análise de inovação e saúde pública',
  );
  assert.equal(finalPassPtBrTextCleanup('Texto correto sem ruído'), 'Texto correto sem ruído');
});

test('finalPassPtBrTextCleanup never returns residual replacement chars', () => {
  const out = finalPassPtBrTextCleanup('Ap�s o jogo, �s 22h em Bras�lia, houve competi��o');
  assert.equal(out.includes('�'), false);
});
