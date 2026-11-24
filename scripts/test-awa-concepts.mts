import assert from "node:assert/strict";
import {
  AWA_VALUATIONS,
  extractPeriodTejidoContext,
  formatSpanishList,
  generateHumanizedPeriodConcepts,
  mapScoreToAwaValuation,
} from "../src/lib/awaConceptGenerator";

// 1. Escala Awá Pit
assert.equal(AWA_VALUATIONS.length, 4);
assert.deepEqual(
  AWA_VALUATIONS.map(v => v.label),
  ["Kuisha Wari", "Wari", "Pichin Wai", "Makas Wai"]
);

assert.equal(mapScoreToAwaValuation(4.8)?.label, "Kuisha Wari");
assert.equal(mapScoreToAwaValuation(4.6)?.label, "Kuisha Wari");
assert.equal(mapScoreToAwaValuation(4.3)?.label, "Wari");
assert.equal(mapScoreToAwaValuation(3.5)?.label, "Pichin Wai");
assert.equal(mapScoreToAwaValuation(2.4)?.label, "Makas Wai");
assert.equal(mapScoreToAwaValuation(null), null);

// 2. Extracción del Tejido por Período
const mockCurriculum = {
  grade: "7°",
  subjectId: "Matemáticas",
  units: [
    {
      id: "u1",
      order: 1,
      title: "MAZA T+T – PRIMER PERIODO",
      topics: [
        {
          id: "P1-H1",
          title: "Numérico variacional",
          ejes: [
            "Números enteros en la recta",
            "Operaciones con enteros",
            "Situaciones problema del resguardo",
          ],
          completedEjes: ["Números enteros en la recta", "Operaciones con enteros"],
          saber: "Reconoce las propiedades de los números enteros",
          hacer: "Resuelve situaciones problema de contabilidad comunitaria",
          ser: "Comparte su saber con respeto en la minga",
          panapain: "Aplica conteos propios en la distribución de cosechas",
          nanpaskas: "Relaciona los enteros con temperaturas y altitudes",
        },
      ],
    },
    {
      id: "u2",
      order: 2,
      title: "PAS T+T – SEGUNDO PERIODO",
      topics: [
        {
          id: "P2-H1",
          title: "Geometría en el tejido",
          ejes: ["Simetría en shingras", "Perímetro y área de parcelas"],
          completedEjes: [],
          saber: "Identifica figuras simétricas en tejidos tradicionales",
          hacer: "Calcula perímetros de parcelas agroecológicas",
          ser: "Cuida el equilibrio espacial de Katsa Su",
        },
      ],
    },
  ],
};

const p1 = extractPeriodTejidoContext(mockCurriculum, 1);
assert.equal(p1.period, 1);
assert.equal(p1.higras[0], "Numérico variacional");
assert.equal(p1.allTopics.length, 3);
assert.equal(p1.completedTopics.length, 2);

const p2 = extractPeriodTejidoContext(mockCurriculum, 2);
assert.equal(p2.period, 2);
assert.deepEqual(p2.allTopics, ["Simetría en shingras", "Perímetro y área de parcelas"]);

// 3. Generación en lenguaje humanizado Awá
const conceptsP1 = generateHumanizedPeriodConcepts({
  context: p1,
  subject: "Matemáticas",
  grade: "7°",
  lengthMode: "sapred",
  schoolContext: "awa_comunitario",
});

for (const key of ["kuisha_wari", "wari", "pichin_wai", "makas_wai"] as const) {
  assert.ok(conceptsP1[key].length > 80, `Concepto ${key} demasiado corto`);
  assert.ok(conceptsP1[key].includes("Matemáticas"), `Concepto ${key} debe nombrar la materia`);
  assert.ok(
    conceptsP1[key].includes("Números enteros en la recta"),
    `Concepto ${key} debe incluir tema real del tejido P1`
  );
}

// Verificar tono humanizado no punitivo en Makas Wai
const lowerMakas = conceptsP1.makas_wai.toLowerCase();
assert.ok(!lowerMakas.includes("fracas"), "Makas Wai no debe usar lenguaje punitivo");
assert.ok(!lowerMakas.includes("reprob"), "Makas Wai no debe usar lenguaje punitivo");
assert.ok(
  lowerMakas.includes("acompañamiento") || lowerMakas.includes("caminar juntos") || lowerMakas.includes("apoyo"),
  "Makas Wai debe invitar al acompañamiento humano y familiar"
);

// Verificar modo ampliado incluye hilos / Pañapain
const conceptsAmpliado = generateHumanizedPeriodConcepts({
  context: p1,
  subject: "Matemáticas",
  grade: "7°",
  lengthMode: "ampliado",
  schoolContext: "awa_agroambiental",
});
assert.ok(conceptsAmpliado.kuisha_wari.length > conceptsP1.kuisha_wari.length);
assert.ok(conceptsAmpliado.kuisha_wari.includes("Pañapain"));

assert.equal(formatSpanishList(["A", "B", "C"]), "A, B y C");

console.log("OK test-awa-concepts: todas las aserciones pasaron (4 valoraciones Awá + Tejido por período + lenguaje humanizado).");
