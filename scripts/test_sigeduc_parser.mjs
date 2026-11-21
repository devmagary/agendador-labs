import assert from "node:assert/strict";
import {
  classifyAdminFunction,
  decodeHtmlEntities,
  parseSigeducReportHtml,
  parseSigeducSchoolSelectStep,
  parseSigeducSearchStep,
} from "../src/lib/sigeduc-parser.ts";
import {
  formatProperName,
  generateUsernameFromName,
  normalizeForComparison,
} from "../src/lib/username-utils.ts";

console.log("=================================================");
console.log("AGENDA LAB SIGEDUC PARSER & USERNAME TEST HARNESS");
console.log("=================================================\n");

let passedCount = 0;
let totalCount = 0;

function runTest(name, fn) {
  totalCount++;
  try {
    fn();
    console.log(`[PASS] Test ${totalCount}: ${name}`);
    passedCount++;
  } catch (err) {
    console.error(`[FAIL] Test ${totalCount}: ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

runTest("decodeHtmlEntities decodes named and numeric Portuguese entities", () => {
  assert.equal(
    decodeHtmlEntities("Coordenador Pedag&#243;gico - Educa&ccedil;&atilde;o B&aacute;sica"),
    "Coordenador Pedagógico - Educação Básica"
  );
  assert.equal(decodeHtmlEntities("REC&#212;NCAVO &amp; SA&Uacute;DE"), "RECÔNCAVO & SAÚDE");
});

runTest("classifyAdminFunction restricts admin access to direction and coordination only", () => {
  assert.equal(classifyAdminFunction("DIRETOR"), "admin");
  assert.equal(classifyAdminFunction("VICE-DIRETOR(A)"), "admin");
  assert.equal(classifyAdminFunction("Coordenador Pedagógico"), "admin");
  assert.equal(classifyAdminFunction(""), null);
  assert.equal(classifyAdminFunction("Apoio Administrativo"), null);
  assert.equal(classifyAdminFunction("Secretário Escolar"), null);
});

runTest("parseSigeducSearchStep and parseSigeducSchoolSelectStep extract JSF tokens", () => {
  const html1 = `
    <form id="demo-form2" action="/sigeduc/public/test.jsf;jsessionid=ABC">
      <input type="hidden" name="DOUBLE_CHECK_TOKEN" value="tok-123" />
      <select name="demo-form2:comboMunicipios">
        <option value="2909802">CRUZ DAS ALMAS</option>
      </select>
      <input type="hidden" name="javax.faces.ViewState" value="j_id1" />
    </form>
  `;
  const step1 = parseSigeducSearchStep(html1);
  assert.deepEqual(step1, {
    action: "/sigeduc/public/test.jsf;jsessionid=ABC",
    doubleCheckToken: "tok-123",
    viewState: "j_id1",
    cruzDasAlmasCode: "2909802",
  });

  const html2 = `
    <form id="j_id_jsp_13167961_18" action="/sigeduc/public/test.jsf">
      <input type="hidden" name="DOUBLE_CHECK_TOKEN" value="tok-456" />
      <table>
        <tr>
          <td>ALBERTO TORRES</td><td>NTE 21</td><td>CRUZ DAS ALMAS</td><td>RUA RUI BARBOSA</td><td>CENTRO</td>
          <td><a href="#" onclick="jsfcljs(document.getElementById('j_id_jsp_13167961_18'),{'j_id_jsp_13167961_18:btn':'j_id_jsp_13167961_18:btn','idEscola':'52076087'},'');">Ir</a></td>
        </tr>
      </table>
      <input type="hidden" name="javax.faces.ViewState" value="j_id2" />
    </form>
  `;
  const step2 = parseSigeducSchoolSelectStep(html2, "RUA RUI BARBOSA");
  assert.deepEqual(step2, {
    action: "/sigeduc/public/test.jsf",
    formId: "j_id_jsp_13167961_18",
    paramKey: "j_id_jsp_13167961_18:btn",
    paramVal: "j_id_jsp_13167961_18:btn",
    idEscola: "52076087",
    doubleCheckToken: "tok-456",
    viewState: "j_id2",
  });
});

runTest("parseSigeducReportHtml preserves first tbody row despite unclosed <tr> in thead and prioritizes admin role", () => {
  const reportHtml = `
    <table>
      <caption>Escola</caption>
      <tbody><tr><td>Escola:</td><td>ALBERTO TORRES</td></tr></tbody>
    </table>
    <table class="tabelaRelatorioBorda">
      <caption> Vagas Acad&#234;micas </caption>
      <thead>
        <tr class="linhaCinza">
          <th>NOME</th><th>Matr&#237;cula</th><th>ESCOLARIDADE</th><th>FORMA&#199;&#195;O</th><th>COMPONENTE CURRICULAR</th><th>CH</th>
        <tr>
      </thead>
      <tbody>
        <tr><td>ADMILSON DE SANTANA SACRAMENTO</td><td>85200201/1</td><td></td><td>Engenharia</td><td>MATEMATICA</td><td>10</td></tr>
        <tr><td>ADMILSON DE SANTANA SACRAMENTO</td><td>85200201/1</td><td></td><td>Engenharia</td><td>FISICA</td><td>4</td></tr>
        <tr><td>RUBENILZA NASCIMENTO DIAS</td><td>11244713/1</td><td></td><td>Quimica</td><td>QUIMICA</td><td>12</td></tr>
      </tbody>
    </table>
    <table class="tabelaRelatorioBorda">
      <caption> Vagas Administrativas </caption>
      <thead>
        <tr class="linhaCinza">
          <th>NOME</th><th>Matr&#237;cula</th><th>ESCOLARIDADE</th><th>FORMA&#199;&#195;O</th><th>FUN&#199;&#195;O</th><th>CH</th>
        <tr>
      </thead>
      <tbody>
        <tr><td>ALDEVANE DE ALMEIDA ARAUJO</td><td>92006226/99</td><td></td><td>Filosofia</td><td>DIRETOR</td><td>40</td></tr>
        <tr><td>CALIANE DA ROCHA SILVA</td><td>11509754/1</td><td></td><td></td><td>Coordenador Pedag&#243;gico</td><td>20</td></tr>
        <tr><td>RUBENILZA NASCIMENTO DIAS</td><td>11244713/99</td><td></td><td>Quimica</td><td>VICE-DIRETOR(A)</td><td>40</td></tr>
        <tr><td>SERVIDOR SEM CARGO</td><td>999999/1</td><td></td><td></td><td></td><td>20</td></tr>
        <tr><th colspan="8"></th></tr>
      </tbody>
    </table>
  `;

  const parsed = parseSigeducReportHtml(reportHtml);
  assert.equal(parsed.academicUniqueCount, 2);
  assert.equal(parsed.adminMatchedCount, 3);
  assert.equal(parsed.ignoredAdminRows, 1);
  assert.equal(parsed.staff.length, 4);

  const byNorm = new Map(parsed.staff.map((s) => [s.normalizedName, s]));
  assert.equal(byNorm.get("admilson de santana sacramento")?.role, "professor");
  assert.equal(byNorm.get("admilson de santana sacramento")?.name, "Admilson de Santana Sacramento");
  assert.equal(byNorm.get("aldevane de almeida araujo")?.role, "admin");
  assert.equal(byNorm.get("caliane da rocha silva")?.role, "admin");
  // Rubenilza apareceu nas duas tabelas: admin prevalece sem duplicar
  assert.equal(byNorm.get("rubenilza nascimento dias")?.role, "admin");
});

runTest("username-utils normalizes, formats names and avoids collisions", () => {
  assert.equal(normalizeForComparison("  Caliane   da Rocha  "), "caliane da rocha");
  assert.equal(formatProperName("MARIA DA CONCEIÇÃO"), "Maria da Conceição");

  const existing = new Set(["admin", "maria.silva"]);
  assert.equal(generateUsernameFromName("Maria da Silva", existing), "maria.silva2");
  assert.equal(generateUsernameFromName("Admilson de Santana Sacramento", existing), "admilson.sacramento");
});

console.log(`\n${passedCount}/${totalCount} testes SIGEduc passaram.`);
