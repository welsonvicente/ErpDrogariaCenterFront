import test from 'node:test'
import assert from 'node:assert/strict'
import { lerArquivoDeCertificado } from './armazenamento.js'

// Conteúdo 100% inventado: só interessa a forma (PEM em texto ou DER binário).
const arquivo = (conteudo, nome = 'x.cer') => new File([conteudo], nome)

test('lerArquivoDeCertificado: PEM em texto vai como está', async () => {
  const pem = '-----BEGIN CERTIFICATE-----\nQUJD\n-----END CERTIFICATE-----\n'
  assert.equal(await lerArquivoDeCertificado(arquivo(pem)), pem)
})

test('lerArquivoDeCertificado: .cer binário (DER) vai em base64, sem perder bytes', async () => {
  const der = new Uint8Array([0x30, 0x82, 0x01, 0x0a, 0xff, 0x00, 0x80, 0xc3, 0x28])
  const base64 = await lerArquivoDeCertificado(arquivo(der))
  assert.deepEqual([...Buffer.from(base64, 'base64')], [...der])
})

test('lerArquivoDeCertificado: sem arquivo devolve vazio e arquivo grande demais é recusado', async () => {
  assert.equal(await lerArquivoDeCertificado(null), '')
  await assert.rejects(() => lerArquivoDeCertificado(arquivo(new Uint8Array(30_001))), /grande demais/)
})
