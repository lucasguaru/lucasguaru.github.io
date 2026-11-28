# Ana Quiz

Aplicação estática em português brasileiro para preparação da AV2 de Teorias Fenomenológicas Existenciais. Não requer instalação, autenticação, backend ou serviços externos.

Endereço solicitado: https://lucasguaru.github.io/ana-quiz/

O repositório já configura `lucasfabiano.com` como domínio personalizado. O GitHub Pages pode redirecionar o endereço acima para esse domínio; Ana Quiz não modifica essa configuração nem o conteúdo dos outros projetos.

## Usar

- **Modo estudo:** selecione temas, escolha uma alternativa e confirme. A correção mostra a opção selecionada, a correta, explicações individuais e fontes. As demais explicações ficam em uma seção expansível.
- **Modo simulado:** escolha 10, 20, 40 ou 80 questões e os temas. Se o conjunto selecionado for menor, o total disponível é informado antes do início. É possível voltar e alterar respostas; nenhuma correção é mostrada antes do encerramento. Respostas em branco exigem confirmação e contam como erros.
- **Revisão:** considera a última resposta confirmada de cada questão. Acertar uma questão remove seu erro pendente. Também é possível revisar os erros de uma sessão específica pelo resultado.
- **Desempenho:** registra todas as tentativas, inclusive repetições, acertos e erros por tema, questões diferentes praticadas e histórico com correção completa. Simulados em andamento não afetam os percentuais.
- **Retomada:** “Salvar e sair” e “Continuar sessão” preservam questão, seleções e ordem. Abrir outra sessão exige confirmação; um estudo parcial é arquivado apenas com as respostas confirmadas, e um simulado incompleto é descartado sem pontuação.
- **Preferências:** tema claro/escuro persistente, teclado, foco visível, regiões semânticas e indicadores textuais além das cores. Reiniciar progresso exige confirmação e afeta somente o namespace do Ana Quiz.

## Conteúdo e referências

| Tema | Questões |
| --- | ---: |
| Kierkegaard e os estádios | 10 |
| Heidegger e o privilégio do Dasein | 10 |
| Sartre: má-fé, em-si e para-si | 15 |
| Depressão e mundo vivido | 10 |
| As três recusas | 10 |
| Yalom e as formas de angústia | 15 |
| Husserl e o itinerário metodológico | 10 |

O banco contém 80 questões autorais (28 práticas, 27 conceituais e 25 interpretativas), quatro alternativas e 320 explicações. Cada questão possui ID estável, tema, tipo, gabarito por ID, páginas/seção/pergunta-guia do roteiro e IDs das referências complementares.

O PDF fornecido é um roteiro, não um gabarito. Não é distribuído. As fontes acadêmicas e notas editoriais estão no JSON e na tela Referências. As notas esclarecem, entre outros pontos, a localização do capítulo sobre má-fé em Sartre, a organização das preocupações de Yalom e o caráter didático da sequência husserliana. Vinhetas não são instrumentos de diagnóstico. O conteúdo foi revisado conceitualmente, mas não representa um gabarito oficial da disciplina.

## Arquitetura

```text
ana-quiz/
  index.html
  favicon.svg
  css/style.css
  js/app.js          # interface, navegação e coordenação das sessões
  js/engine.js       # embaralhamento, sessões, pontuação e estatísticas
  js/storage.js      # persistência e validação da versão
  data/subjects.json
  data/fenomenologia-av2.json
  tests/engine.test.js
  package.json       # apenas execução dos testes; sem dependências
```

Para adicionar uma matéria, crie outro JSON seguindo o mesmo esquema e registre `id`, `title`, `description` e `file` em `subjects.json`. Os caminhos são relativos ao `index.html`. O seletor de matérias aparece quando há mais de uma entrada. IDs de questões precisam permanecer estáveis dentro de cada matéria. Mantenha os bancos antigos disponíveis enquanto houver histórico que os referencie; mudanças incompatíveis exigem migração explícita de persistência.

O embaralhamento usa Fisher–Yates. Ordem das perguntas e IDs das alternativas são armazenados por sessão; a pontuação nunca depende da letra visual ou da posição da alternativa.

## Persistência e privacidade

Chaves exclusivas: `ana-quiz:progress:v1` e `ana-quiz:theme:v1`. O estado tem `schemaVersion: 1`, sessão ativa e histórico. Respostas em branco de simulados concluídos usam o marcador `__blank__`. Históricos de matérias diferentes são preservados e filtrados por matéria.

Cada seleção é salva automaticamente. Dados corrompidos ou incompatíveis geram aviso sem sobrescrita silenciosa; reiniciar permite um novo estado. Se o armazenamento for bloqueado ou exceder a quota, o quiz continua em memória com aviso. Alterações em outra aba são carregadas pelo evento `storage`.

Não há analytics, rastreadores, cookies, fontes remotas ou coleta de dados pessoais. O código solicita somente arquivos estáticos da própria origem. Respostas e resultados nunca são enviados a servidores. Links acadêmicos só são abertos por ação explícita e não enviam o referenciador. Limpar os dados do navegador perde o progresso; não há sincronização entre dispositivos. O host do site pode manter seus próprios logs de acesso, independentes do quiz.

## Desenvolvimento e testes

Na raiz do repositório:

```sh
python -m http.server 8766 --bind 127.0.0.1
node --test ana-quiz/tests/engine.test.js
```

Abra `http://127.0.0.1:8766/ana-quiz/`. Não abra `index.html` por `file://`, pois os bancos são carregados por `fetch` da própria origem. Não existe etapa de build.

Os oito testes automatizados verificam contagens/esquema/referências, permutação, filtros e tamanhos de simulado, pontuação por IDs em 30 embaralhamentos, exclusão de respostas não confirmadas e simulados incompletos das estatísticas, revisão pela resposta mais recente, persistência e dados inválidos.

Validação de navegador executada com Chrome/Playwright, além de verificação do modo estudo no navegador integrado: estudo correto/incorreto; quatro explicações; retomada; revisão; histórico; confirmação/cancelamento de reinício; tamanhos 10/20/40/80; simulado completo com 40/80 acertos; voltar e alterar respostas; encerramento em branco; filtro de um tema; armazenamento indisponível/corrompido; temas claro/escuro; viewports 1536×1024, 390×844 e 320×700; link de salto, seleção e confirmação por teclado, foco na correção; ausência de overflow horizontal, erros JavaScript e requisições externas. Capturas e o script de integração ficam fora do conteúdo publicado.

## Publicação

O GitHub Pages existente publica a raiz da branch `main` pelo fluxo automático `pages build and deployment`. Um push contendo apenas `ana-quiz/` disponibiliza a pasta sem modificar outros projetos. Há também um workflow legado `Deploy Portfolio`, que já falhava por depender de arquivos de build ausentes; ele não é necessário ao fluxo automático e não foi alterado.
