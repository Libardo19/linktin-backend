const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { resolve } = require('node:path');
const { setTimeout: esperar } = require('node:timers/promises');
const { io } = require('socket.io-client');
const { frontend, backend, api, verificarLocal, registrar } = require('../../../../qa-local/local');

const compose = resolve(__dirname, '../../../../qa-local/compose.yml');
const resultados = [];

async function caso(criterio, prueba) {
  try {
    await prueba();
    resultados.push({ Criterio: criterio, Resultado: 'Aprobada', Conclusión: 'Cumple' });
  } catch (error) {
    resultados.push({ Criterio: criterio, Resultado: 'Fallida', Conclusión: error.message });
    process.exitCode = 1;
  }
}

async function entradaInvalida(body) {
  const response = await fetch(backend + '/api/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(10_000),
  });
  assert.ok([400, 422].includes(response.status), 'HTTP esperado 400/422, recibido ' + response.status);
  assert.equal((await response.json()).success, false);
  assert.equal((await api('/health')).status, 'ok');
}

function esperarConexion(socket) {
  return new Promise((resolvePromise, reject) => {
    const conectado = () => { clearTimeout(timer); resolvePromise(); };
    const timer = setTimeout(() => {
      socket.off('connect', conectado);
      reject(new Error('Socket.IO no conectó en 12 segundos'));
    }, 12_000);
    socket.once('connect', conectado);
  });
}

function postgres(...args) {
  execFileSync('docker', ['compose', '-f', compose, ...args], { stdio: 'inherit', timeout: 90_000 });
}

async function main() {
  await verificarLocal();
  for (const [nombre, entrada] of [['Objeto vacío', '{}'], ['Nulo', 'null'], ['JSON corrupto', '{"email":'], ['Formatos incorrectos', '{"email":17,"password":false}']]) {
    await caso(nombre + ' → 400/422 y API activa', () => entradaInvalida(entrada));
  }

  await caso('Reconexión automática de Socket.IO tras perder el transporte', async () => {
    const { token } = await registrar('candidato');
    const socket = io(backend, { auth: { token }, transports: ['websocket'], autoConnect: false });
    try {
      const primera = esperarConexion(socket);
      socket.connect();
      await primera;
      const anterior = socket.id;
      const reconexion = esperarConexion(socket);
      socket.io.engine.close();
      await reconexion;
      assert.notEqual(socket.id, anterior);
      console.log('Socket.IO se reconectó: %s → %s', anterior, socket.id);
    } finally {
      socket.disconnect();
    }
  });

  await caso('Respuesta controlada durante caída de PostgreSQL y recuperación sin reiniciar Express', async () => {
    const estado = await api('/api/ofertas?page=1&limit=5');
    assert.equal(estado.success, true);
    const inicio = Date.now();
    try {
      postgres('stop', 'postgres');
      const response = await fetch(backend + '/api/ofertas?page=1&limit=5', { signal: AbortSignal.timeout(18_000) });
      assert.ok([500, 503].includes(response.status), 'HTTP durante caída: ' + response.status);
      const error = await response.json();
      assert.deepEqual(error, { success: false, message: 'Error interno del servidor' });
      assert.equal((await api('/health')).status, 'ok');
    } finally {
      postgres('up', '-d', '--wait', 'postgres');
    }
    const limite = Date.now() + 20_000;
    while (Date.now() < limite) {
      const response = await fetch(backend + '/api/ofertas?page=1&limit=5', { signal: AbortSignal.timeout(5000) })
        .catch(() => null);
      if (response?.ok && (await response.json()).success) {
        console.log('Consulta recuperada en %d ms desde el inicio de la interrupción.', Date.now() - inicio);
        return;
      }
      await esperar(500);
    }
    throw new Error('PostgreSQL se levantó pero la API no volvió a consultar dentro del plazo.');
  });
  assert.equal((await fetch(frontend)).status, 200);
  console.table(resultados.map((fila) => ({ Tipo: 'Fiabilidad', Herramienta: 'Node.js', ...fila })));
}

main().catch((error) => { console.error(error.message, error.cause?.message || ''); process.exitCode = 1; });
