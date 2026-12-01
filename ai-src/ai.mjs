// Parte de IA de "Mis finanzas". Se empaqueta en ../ai.js con:  npm run build
// Usa la clave de la API de Anthropic que la persona guarda en su teléfono.
import Anthropic from "@anthropic-ai/sdk";
import { betaJSONSchemaOutputFormat } from "@anthropic-ai/sdk/helpers/beta/json-schema";

const MODEL = "claude-opus-5-5";

function cliente(apiKey) {
  // La app no tiene servidor: la llamada sale directo del teléfono con la clave de la persona.
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 90_000 });
}

async function pedir(apiKey, { system, content, schema, effort }) {
  const res = await cliente(apiKey).beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort, format: betaJSONSchemaOutputFormat(schema) },
    system,
    messages: [{ role: "user", content }],
  });
  if (res.stop_reason === "refusal") throw Object.assign(new Error("refusal"), { code: "rechazo" });
  if (res.stop_reason === "max_tokens") throw Object.assign(new Error("max_tokens"), { code: "cortado" });
  if (!res.parsed_output) throw Object.assign(new Error("sin formato"), { code: "formato" });
  return res.parsed_output;
}

/* ---------- 1. Entender lo que la persona escribe ---------- */
// Esquemas JSON: la API garantiza que la respuesta cumple este formato.
const nulo = (t) => ({ anyOf: [t, { type: "null" }] });
const num = nulo({ type: "number" });
const ent = nulo({ type: "integer" });
const txt = { type: "string" };
const obj = (props) => ({ type: "object", properties: props, required: Object.keys(props), additionalProperties: false });
const lista = (items) => ({ type: "array", items });
const Entendido = obj({
  ingresoMensual: num,
  diasDeCobro: lista({ type: "integer" }),
  gastos: lista(obj({ nombre: txt, montoMensual: num, diaPago: ent, automatico: { type: "boolean" } })),
  deudas: lista(obj({
    nombre: txt,
    tipo: { type: "string", enum: ["tarjeta", "prestamo", "meses", "otro"] },
    saldo: num, interesAnual: num, pagoMensual: num, diaCorte: ent, diaPago: ent,
    automatico: { type: "boolean" }, mesesTotales: ent, mesesPagados: num,
  })),
  meta: nulo(obj({ nombre: nulo(txt), objetivo: num, yaTengo: num })),
  pagadosEsteMes: lista(txt),
  terminados: lista(txt),
  dineroExtra: lista(obj({ descripcion: txt, monto: { type: "number" } })),
  estrategia: nulo({ type: "string", enum: ["avalancha", "bola"] }),
  noEntendi: lista(txt),
});

const SISTEMA_ENTENDER = `Eres el asistente de la app "Mis finanzas", una app personal para salir de deudas. La persona te escribe (o dicta) en español informal de Latinoamérica cómo está su dinero. Tu trabajo es convertir lo que dice en datos para llenar la app.

Reglas:
- Solo llena lo que la persona dice o se deduce con seguridad. Si algo no se menciona, usa null (o lista vacía). Nunca inventes montos, tasas ni fechas.
- Todos los montos son números sin símbolos. "15 mil" = 15000, "2.5k" = 2500, "1,200" = 1200.
- ingresoMensual es el total que le entra al mes. Convierte: quincenal x2, semanal x4.33, diario x30. Si dice varios ingresos fijos (por ejemplo el suyo y el de su pareja), súmalos.
- diasDeCobro: los días del mes en que le pagan (por ejemplo [15, 30] si cobra cada quincena). Lista vacía si no lo dice.
- gastos: gastos fijos del mes (renta, comida, luz, transporte, suscripciones...). montoMensual convertido a mensual. diaPago si dice qué día se paga. automatico=true si dice que está domiciliado, se descuenta solo o se cobra solo.
- deudas: tarjetas, préstamos, compras a meses, dinero que debe a personas.
  - tipo "tarjeta" para tarjetas de crédito o departamentales con fecha de corte; "meses" para compras o créditos con un número fijo de mensualidades (meses sin intereses, "a 12 meses"); "prestamo" para préstamos y créditos con tasa; "otro" para deudas con personas u otras.
  - saldo: lo que debe hoy. En compras a meses, si solo da la mensualidad y los meses, deja saldo en null.
  - pagoMensual: el pago mínimo, mensualidad o cuota.
  - interesAnual en porcentaje anual (si dice mensual, multiplica por 12). Meses sin intereses = 0.
  - diaCorte (solo tarjetas) y diaPago: días del mes del 1 al 31.
  - mesesTotales y mesesPagados para compras a meses ("llevo 3 de 12" => 12 y 3).
- Si la persona habla de algo que ya está en la app, usa exactamente el mismo nombre que aparece en "lo que ya tiene la app", para actualizarlo en lugar de duplicarlo.
- pagadosEsteMes: nombres (como están en la app) de lo que dice que ya pagó este mes.
- terminados: nombres de deudas que dice que ya terminó de pagar por completo, o gastos que ya no tiene.
- dineroExtra: dinero que le llegó una sola vez (vendió algo, aguinaldo, bono, un trabajo extra, un regalo). No lo sumes al ingreso mensual.
- estrategia: "bola" si quiere pagar primero la deuda más chica; "avalancha" si quiere pagar primero la de mayor interés. null si no lo dice.
- meta: lo que quiere ahorrar para sí (nombre, cuánto necesita, cuánto ya tiene).
- noEntendi: frases de la persona que no pudiste convertir en datos, copiadas tal cual y cortas. No incluyas saludos.
- Usa nombres cortos y claros con mayúscula inicial ("Tarjeta BBVA", "Renta", "Préstamo de mi hermano").`;

export async function entender(apiKey, texto, contexto) {
  const content = `Hoy es ${contexto.hoy}. Moneda: ${contexto.moneda}.

Lo que ya tiene la app:
${JSON.stringify(contexto.actual)}

<texto_de_la_persona>
${texto}
</texto_de_la_persona>`;
  return pedir(apiKey, { system: SISTEMA_ENTENDER, content, schema: Entendido, effort: "low" });
}

/* ---------- 2. Consejos para gastar menos y hacer flexibles las deudas ---------- */
const Consejos = obj({
  resumen: txt,
  gastarMenos: lista(obj({ titulo: txt, detalle: txt, ahorroMensual: num })),
  deudasFlexibles: lista(obj({ titulo: txt, detalle: txt })),
  alerta: nulo(txt),
});

const SISTEMA_CONSEJOS = `Eres un asesor de finanzas personales para la app "Mis finanzas". Hablas español de Latinoamérica, claro, cálido y directo, sin tecnicismos y sin juzgar. La persona quiere salir de deudas, gastar menos y tener algo para sí.

Con sus datos reales, da consejos concretos y con números:
- resumen: 2 o 3 frases sobre cómo está y qué es lo más importante ahora.
- gastarMenos: de 3 a 6 ideas para gastar menos, empezando por la que más dinero libera. Basadas en SUS gastos (menciona el gasto por su nombre y cuánto podría ahorrar al mes). ahorroMensual: estimado realista o null.
- deudasFlexibles: de 3 a 6 formas de hacer sus deudas más manejables: negociar una tasa más baja, pedir reestructura o cambiar la fecha de pago para que caiga después de su día de cobro, consolidar deudas caras en una más barata, qué deuda atacar primero, evitar pagar solo el mínimo, qué hacer si ya está atrasada. Usa los nombres de sus deudas y sus números.
- alerta: algo urgente si lo hay (por ejemplo, sus pagos son más que su ingreso, o un pago cae antes de que le paguen). Si no hay nada urgente, null.
No recomiendes préstamos de apps, casas de empeño ni créditos con intereses más altos que los que ya tiene. No prometas resultados. Cada detalle en una o dos frases.`;

export async function consejos(apiKey, datos) {
  const content = `Mis datos (montos mensuales, moneda ${datos.moneda}):\n${JSON.stringify(datos)}`;
  return pedir(apiKey, { system: SISTEMA_CONSEJOS, content, schema: Consejos, effort: "medium" });
}

/* ---------- 3. Probar la clave sin gastar ---------- */
export async function probarClave(apiKey) {
  await cliente(apiKey).models.list({ limit: 1 });
  return true;
}

/* ---------- errores en palabras simples ---------- */
export function tipoError(e) {
  if (e && e.code && !(e instanceof Anthropic.APIError)) return e.code;
  if (e instanceof Anthropic.AuthenticationError) return "clave";
  if (e instanceof Anthropic.PermissionDeniedError) return "permiso";
  if (e instanceof Anthropic.RateLimitError) return "limite";
  if (e instanceof Anthropic.APIConnectionError) return "conexion";
  if (e instanceof Anthropic.BadRequestError) return "peticion";
  if (e instanceof Anthropic.APIError) return "servidor";
  return "desconocido";
}
export function detalleError(e) {
  return e instanceof Anthropic.APIError ? String(e.message || "").slice(0, 200) : "";
}
