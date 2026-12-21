window.LeilaLab = (() => {
  let isAdmin = false;
  let entidadesCache = [];
  let associacoesCache = [];
  let initialized = false;
  const labMsgsMap = new Map();
  let labMsgSeq = 0;

  const escHtml = (str = '') =>
    String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const escAttr = (str = '') =>
    String(str).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');

  const formatarTexto = (txt = '') =>
    escHtml(txt)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/\n/g, '<br>');

  const RELACOES_OPT = [
    ['USA', 'Usa'],
    ['PRODUZ', 'Produz'],
    ['PERTENCE_A', 'Pertence a'],
    ['FORNECE', 'Fornece'],
    ['RESPONSAVEL_POR', 'Responsável por'],
    ['COMPARAVEL_COM', 'Comparável com'],
    ['EQUIVALE_A', 'Equivale a'],
    ['CRIOU', 'Criou'],
    ['RELACIONADO_A', 'Relacionado a']
  ];

  async function verificarAcessoAdmin() {
    try {
      const res = await StocklyAPI.request('/assistente/lab/acesso');
      isAdmin = Boolean(res?.is_admin);
    } catch {
      isAdmin = false;
    }

    document.querySelectorAll('.stk-nav-admin').forEach(el => {
      el.classList.toggle('d-none', !isAdmin);
    });
    return isAdmin;
  }

  function temAcesso() {
    return isAdmin;
  }

  // ==================== POPOVERS EXPLICATIVOS DO LABORATÓRIO ====================
  let popoversLabInit = false;
  let popoverAtivo = null;

  const fecharPopoverAtivo = () => {
    if (popoverAtivo) {
      try { popoverAtivo.hide(); } catch {}
      popoverAtivo = null;
    }
  };

  function criarBotaoPopover({ title, content, placement = 'top' }) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'stk-lab-help-pop';
    btn.setAttribute('aria-label', `Como funciona: ${title}`);
    btn.innerHTML = '<i class="ph-bold ph-question"></i>';

    const pop = new bootstrap.Popover(btn, {
      title,
      content,
      html: true,
      sanitize: false,
      trigger: 'manual',
      placement,
      container: 'body',
      customClass: 'stk-lab-popover'
    });

    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (popoverAtivo === pop) {
        fecharPopoverAtivo();
      } else {
        fecharPopoverAtivo();
        pop.show();
        popoverAtivo = pop;
      }
    });

    return btn;
  }

  function anexarPopover(alvo, cfg, modo = 'append') {
    const el = typeof alvo === 'string' ? document.querySelector(alvo) : alvo;
    if (!el || el.dataset.labPopBound === '1') return;
    el.dataset.labPopBound = '1';
    const btn = criarBotaoPopover(cfg);
    if (modo === 'after') {
      el.insertAdjacentElement('afterend', btn);
    } else {
      el.appendChild(btn);
    }
  }

  function inicializarPopoversLab() {
    if (popoversLabInit || typeof bootstrap === 'undefined' || !bootstrap.Popover) return;
    popoversLabInit = true;

    const prevEl = (id) => document.getElementById(id)?.previousElementSibling || null;

    const itens = [
      // Cabeçalho
      {
        alvo: '#view-leila-lab button[onclick*="treinarPadroes"]',
        modo: 'after',
        title: 'Treinar Python ML',
        placement: 'bottom',
        content: 'Executa agora o <code>aprender_padroes.py</code> para recalcular prazos reais dos fornecedores, taxa de atraso, consumo médio, chapas por pallet, facas do Ecoflow e limpeza de sinônimos.'
      },

      // KPIs
      {
        alvo: prevEl('labKpiEntidades'),
        title: 'Entidades Cadastradas',
        content: 'Total de <strong>Pessoas, Itens, Chapas, Facas, Fornecedores, Conceitos ou Regras</strong> ensinados no Laboratório que a Leila já reconhece no chat.'
      },
      {
        alvo: prevEl('labKpiAssociacoes'),
        title: 'Associações Ativas',
        content: 'Quantidade de ligações entre entidades (ex.: <em>Renilson → Responsável por → Aprovação de Arte</em> ou <em>Chapa N35 → Comparável com → Chapa N45</em>).'
      },
      {
        alvo: prevEl('labKpiRegras'),
        title: 'Regras Ativas',
        content: 'Respostas calibradas (Q&A), aprovações e correções ativas em <code>assistente_aprendizado</code>. Têm prioridade máxima quando alguém fizer uma pergunta equivalente.'
      },
      {
        alvo: prevEl('labKpiSinonimos'),
        title: 'Sinônimos',
        content: 'Apelidos e gírias internas traduzidos automaticamente para os nomes oficiais do Stockly antes da Leila buscar no banco.'
      },
      {
        alvo: prevEl('labKpiPendencias'),
        title: 'Fila Sem Resposta',
        content: 'Perguntas reais da equipe que a Leila não soube responder. Abra a aba <strong>Fila & Regras Aprendidas</strong> e clique em <em>Treinar</em> para ensinar em poucos segundos.'
      },

      // Aba 1: Chat de Teste + Studio de Correção
      {
        alvo: '#labTabChat .stk-lab-panel .fw-semibold.small.text-dark',
        title: 'Teste Interativo com Raio-X',
        placement: 'bottom',
        content: 'Use este chat para testar perguntas antes ou depois de ensinar. Embaixo de cada resposta aparece o <strong>Raio-X</strong> (intenção, se detectou comparação e status).<br>Se ela errar, clique em <strong>Corrigir / Treinar</strong> para carregar tudo no Studio ao lado.'
      },
      {
        alvo: '#labStudioCard .fw-semibold.small.text-dark',
        title: 'Studio de Correção & Tipagem',
        placement: 'bottom',
        content: 'Central de ensino da Leila: classifique o assunto, defina o tipo de dado, crie ou associe entidades, configure comparações e salve respostas com variações orgânicas.'
      },
      {
        alvo: 'label[for="labStPergunta"]',
        title: 'Pergunta em Treinamento',
        content: 'Pergunta de referência que ativa este aprendizado. Ao clicar em <strong>Corrigir / Treinar</strong> no chat ou na fila, ela vem preenchida automaticamente.'
      },
      {
        alvo: 'label[for="labStClasse"]',
        title: 'Classificação (É uma...)',
        content: 'Indica o que é o assunto ensinado:<br>• <strong>Pessoa:</strong> equipe, gestores ou clientes<br>• <strong>Item / Chapa / Faca:</strong> produtos e moldes<br>• <strong>Fornecedor / Categoria:</strong> suprimentos<br>• <strong>Conceito / Regra:</strong> processos internos da fábrica.'
      },
      {
        alvo: 'label[for="labStSubtipo"]',
        title: 'Tipo / Subtipo',
        content: 'Detalha a classe escolhida — por exemplo: <em>Gerente</em> (para Pessoa), <em>Caixa Oitavada</em> (para Item) ou <em>Corte Rotativo</em> (para Faca).'
      },
      {
        alvo: 'label[for="labStEhComparacao"]',
        title: 'É comparação?',
        content: 'Ative quando a pergunta compara dois itens (ex.: <em>Sapelba vs Klabin</em>, <em>N35 vs N45</em>). Libera o bloco <strong>Entidade B</strong> para salvar o vínculo <code>COMPARAVEL_COM</code> e gera variações em tom comparativo.'
      },
      {
        alvo: 'label[for="labStTipoDado"]',
        title: 'Tipo de Dado (Tipagem)',
        content: 'Define o formato do campo de valor ao lado e como a Leila exibe esse dado:<br>• <strong>Text:</strong> texto livre<br>• <strong>Date:</strong> calendário (exibe em DD/MM/AAAA)<br>• <strong>Select:</strong> lista fixa de opções válidas<br>• <strong>Number:</strong> número formatado.'
      },
      {
        alvo: 'label[for="labStSelectOpcoes"]',
        title: 'Opções do Select',
        content: 'Digite as opções permitidas separadas por vírgula (ex.: <em>Plana, Rotativa, Híbrida</em>). O campo acima vira um menu suspenso imediatamente para você escolher o valor padrão.'
      },
      {
        alvo: document.getElementById('labStCriarEntidade')?.closest('.d-flex')?.querySelector('span'),
        title: 'Entidade Principal',
        content: '<strong>Criar nova ligado:</strong> cadastra uma entidade nova com nome, apelidos (que já viram sinônimos) e descrição.<br><strong>Desligado:</strong> atualiza e vincula uma entidade já existente sem duplicar.'
      },
      {
        alvo: '#labStBlocoComparacao .small.fw-semibold.text-primary',
        title: 'Entidade Comparada (Lado B)',
        content: 'Escolha uma entidade existente ou informe o nome de uma nova para criar automaticamente a relação <strong>Comparável com</strong> junto à Entidade Principal.'
      },
      {
        alvo: document.getElementById('labStAssocsWrap')?.previousElementSibling?.querySelector('span'),
        title: 'Associações desta Entidade',
        content: 'Clique em <strong>+ Vincular</strong> para ligar esta entidade a outras já cadastradas (ex.: <em>Usa</em>, <em>Produz</em>, <em>Fornece</em>, <em>Responsável por</em>) com valor opcional (ex.: <em>2x</em>). A Leila cita esses vínculos ao responder.'
      },
      {
        alvo: 'label[for="labStRespostaCorreta"]',
        title: 'Como a Leila deve responder',
        content: 'Escreva a resposta base ideal. Você pode usar <code>**negrito**</code> para destacar nomes, medidas ou prazos importantes.'
      },
      {
        alvo: 'label[for="labStSalvarQa"]',
        title: 'Fixar regra Q&A',
        content: '<strong>Ligado:</strong> salva a pergunta + resposta com variações automáticas em <code>assistente_aprendizado</code>.<br><strong>Desligado:</strong> salva apenas a entidade e suas associações.'
      },
      {
        alvo: 'label[for="labStVariacoes"]',
        title: 'Variações Orgânicas',
        content: 'Ao salvar, a Leila gera automaticamente de <strong>6 a 8 formas diferentes</strong> de responder a mesma informação e alterna entre elas sem repetir.<br>Clique em <strong>Gerar agora</strong> para pré-visualizar ou editar cada linha antes de salvar.'
      },
      {
        alvo: 'label[for="labStPalavrasChave"]',
        title: 'Outras formas de perguntar',
        content: 'Liste jeitos alternativos que a equipe usa para fazer a mesma pergunta, <strong>1 frase por linha</strong> (pode usar vírgulas normalmente). Qualquer linha cadastrada dispara esta resposta.'
      },

      // Aba 2: Entidades & Tipagem
      {
        alvo: '#labEntidadesCard button[onclick*="abrirNovaEntidadeNoStudio"]',
        modo: 'after',
        title: 'Catálogo de Entidades & Tipagem',
        placement: 'left',
        content: 'Visualize todas as entidades criadas. Filtre por <strong>Classe</strong>, <strong>Tipo de Dado</strong> ou busca livre, e clique no lápis para editar qualquer item no Studio.'
      },

      // Aba 3: Associações
      {
        alvo: prevEl('labAssocOrigem'),
        title: 'Entidade Origem',
        content: 'Quem inicia a ligação (ex.: <em>Renilson</em>, <em>Chapa N45</em> ou <em>Klabin</em>).'
      },
      {
        alvo: prevEl('labAssocTipo'),
        title: 'Tipo de Relação',
        content: 'Define o significado da conexão entre Origem e Destino (ex.: <em>Usa</em>, <em>Produz</em>, <em>Responsável por</em>, <em>Comparável com</em>).'
      },
      {
        alvo: prevEl('labAssocDestino'),
        title: 'Entidade Destino',
        content: 'O alvo conectado à origem (ex.: <em>Aprovação de Arte</em> ou <em>Maleta GG</em>).'
      },
      {
        alvo: prevEl('labAssocTipoDado'),
        title: 'Tipagem da Relação',
        content: 'Define o tipo de dado do valor complementar ao lado (<strong>Text</strong>, <strong>Date</strong>, <strong>Number</strong> ou <strong>Select</strong>).'
      },
      {
        alvo: prevEl('labAssocValor'),
        title: 'Valor / Peso',
        content: 'Dado extra da associação (ex.: <em>2x</em>, <em>12 dias</em> ou uma data). O campo se adapta ao tipo escolhido ao lado.'
      },

      // Aba 4: Fila & Regras
      {
        alvo: '#labPendenciasCard h6',
        title: 'Perguntas Não Respondidas',
        content: 'Fila automática de tudo que os usuários perguntaram e a Leila não entendeu. Clique em <strong>Treinar</strong> para levar a pergunta ao Studio, ensinar e limpar da fila.'
      },
      {
        alvo: '#labRegrasCard h6',
        title: 'Regras & Correções Ativas',
        content: 'Mostra todas as regras ativas ensinadas pelo modal <strong>?</strong> ou pelo Laboratório, quantas variações orgânicas cada uma possui e quantas vezes foi usada. A lixeira desativa a regra.'
      }
    ];

    itens.forEach(item => {
      if (item.alvo) anexarPopover(item.alvo, item, item.modo || 'append');
    });

    document.addEventListener('click', (e) => {
      if (!popoverAtivo) return;
      if (e.target.closest('.stk-lab-popover') || e.target.closest('.stk-lab-help-pop')) return;
      fecharPopoverAtivo();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') fecharPopoverAtivo();
    });

    document.querySelectorAll('#labTabs [data-bs-toggle="pill"]').forEach(tab => {
      tab.addEventListener('shown.bs.tab', fecharPopoverAtivo);
    });

    document.querySelector('.stk-lab-studio-scroll')?.addEventListener('scroll', fecharPopoverAtivo, { passive: true });
    document.getElementById('labChatMessages')?.addEventListener('scroll', fecharPopoverAtivo, { passive: true });
  }

  function bindEventsOnce() {
    if (initialized) return;
    initialized = true;

    document.getElementById('formLabChat')?.addEventListener('submit', enviarTesteChatLab);
    document.getElementById('formLabStudio')?.addEventListener('submit', salvarTreinamentoStudio);
    document.getElementById('formLabNovaAssoc')?.addEventListener('submit', salvarNovaAssociacao);

    document.getElementById('labStEhComparacao')?.addEventListener('change', atualizarUiStudio);
    document.getElementById('labStCriarEntidade')?.addEventListener('change', atualizarUiStudio);
    document.getElementById('labStTipoDado')?.addEventListener('change', renderCampoValorTipadoStudio);
    document.getElementById('labStSelectOpcoes')?.addEventListener('input', renderCampoValorTipadoStudio);

    document.getElementById('labAssocTipoDado')?.addEventListener('change', (e) => {
      const inp = document.getElementById('labAssocValor');
      if (!inp) return;
      const t = e.target.value;
      inp.type = t === 'DATE' ? 'date' : (t === 'NUMBER' ? 'number' : 'text');
      inp.placeholder = t === 'NUMBER' ? 'Ex.: 2' : (t === 'SELECT' ? 'Opção' : 'Ex.: 2x');
    });

    ['labFiltroEntClasse', 'labFiltroEntTipo'].forEach(id => {
      document.getElementById(id)?.addEventListener('change', carregarEntidades);
    });
    document.getElementById('labFiltroEntBusca')?.addEventListener('input', carregarEntidades);

    renderCampoValorTipadoStudio();
    atualizarUiStudio();
    inicializarPopoversLab();
  }

  async function abrirView() {
    if (!isAdmin) {
      StocklyUI.toast('Acesso restrito a administradores do Ecoflow.', 'warning');
      return;
    }
    bindEventsOnce();
    await carregarTudo();
  }

  async function carregarTudo() {
    await Promise.all([
      carregarResumo(),
      carregarEntidades(),
      carregarAssociacoes(),
      carregarAuditoria()
    ]);
  }

  async function carregarResumo() {
    try {
      const r = await StocklyAPI.request('/assistente/lab/resumo');
      document.getElementById('labKpiEntidades').textContent = r.entidades ?? 0;
      document.getElementById('labKpiAssociacoes').textContent = r.associacoes ?? 0;
      document.getElementById('labKpiRegras').textContent = r.regras ?? 0;
      document.getElementById('labKpiSinonimos').textContent = r.sinonimos ?? 0;
      document.getElementById('labKpiPendencias').textContent = r.pendencias ?? 0;
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
    }
  }

  function popularSelectsEntidades() {
    const opcoesHtml = `<option value="">Selecione a entidade...</option>` +
      entidadesCache.map(e =>
        `<option value="${e.id}">[${escHtml(e.classe)}] ${escHtml(e.nome)}${e.subtipo ? ' — ' + escHtml(e.subtipo) : ''}</option>`
      ).join('');

    ['labStEntidadeSelect', 'labStCompEntidadeB', 'labAssocOrigem', 'labAssocDestino'].forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      const atual = el.value;
      el.innerHTML = opcoesHtml;
      if (atual && el.querySelector(`option[value="${atual}"]`)) el.value = atual;
    });
  }

  async function carregarEntidades() {
    const qs = new URLSearchParams({
      classe: document.getElementById('labFiltroEntClasse')?.value || '',
      tipo_dado: document.getElementById('labFiltroEntTipo')?.value || '',
      busca: document.getElementById('labFiltroEntBusca')?.value || ''
    });

    try {
      entidadesCache = await StocklyAPI.request(`/assistente/lab/entidades?${qs.toString()}`);
      popularSelectsEntidades();

      const tb = document.getElementById('tbLabEntidades');
      if (!tb) return;

      tb.innerHTML = entidadesCache.length ? entidadesCache.map(e => {
        const valorTxt = e.tipo_dado === 'SELECT' && e.opcoes_select?.length
          ? `${e.valor_padrao || '-'} <div class="text-secondary" style="font-size:0.7rem;">Opções: ${escHtml(e.opcoes_select.join(', '))}</div>`
          : escHtml(e.valor_padrao || '-');

        return `
          <tr>
            <td>
              <div class="fw-semibold text-dark">${escHtml(e.nome)}</div>
              ${e.descricao ? `<div class="text-secondary text-truncate" style="max-width:240px;font-size:0.72rem;">${escHtml(e.descricao)}</div>` : ''}
            </td>
            <td>
              <span class="badge bg-light text-dark border">${escHtml(e.classe)}</span>
              ${e.subtipo ? `<div class="text-secondary" style="font-size:0.72rem;">${escHtml(e.subtipo)}</div>` : ''}
            </td>
            <td><span class="badge bg-primary-subtle text-primary">${escHtml(e.tipo_dado)}</span></td>
            <td>${valorTxt}</td>
            <td class="text-secondary">${escHtml(e.apelidos || '-')}</td>
            <td><span class="badge bg-success-subtle text-success">${e.total_associacoes || 0}</span></td>
            <td class="text-end text-nowrap">
              <button type="button" class="btn btn-sm btn-light border me-1"
                onclick="LeilaLab.editarEntidadeNoStudio(${e.id})" title="Editar no Studio">
                <i class="ph ph-pencil-simple"></i>
              </button>
              <button type="button" class="btn btn-sm btn-light border text-danger"
                onclick="LeilaLab.removerEntidade(${e.id}, '${escAttr(e.nome)}')" title="Desativar">
                <i class="ph ph-trash"></i>
              </button>
            </td>
          </tr>
        `;
      }).join('') : `<tr><td colspan="7" class="text-center text-secondary py-4">Nenhuma entidade cadastrada no Laboratório ainda.</td></tr>`;
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
    }
  }

  async function carregarAssociacoes() {
    try {
      associacoesCache = await StocklyAPI.request('/assistente/lab/associacoes');
      const tb = document.getElementById('tbLabAssociacoes');
      if (!tb) return;

      tb.innerHTML = associacoesCache.length ? associacoesCache.map(a => `
        <tr>
          <td>
            <span class="fw-semibold">${escHtml(a.origem_nome)}</span>
            <span class="badge bg-light text-secondary border ms-1">${escHtml(a.origem_classe)}</span>
          </td>
          <td><span class="badge bg-info-subtle text-info-emphasis">${escHtml(a.tipo_relacao)}</span></td>
          <td>
            <span class="fw-semibold">${escHtml(a.destino_nome)}</span>
            <span class="badge bg-light text-secondary border ms-1">${escHtml(a.destino_classe)}</span>
          </td>
          <td>
            <span class="badge bg-light text-dark border">${escHtml(a.tipo_dado_relacao)}</span>
            <span class="ms-1">${escHtml(a.valor_relacao || '-')}</span>
          </td>
          <td class="text-secondary">${escHtml(a.criado_por_nome || '-')}</td>
          <td class="text-end">
            <button type="button" class="btn btn-sm btn-light border text-danger"
              onclick="LeilaLab.removerAssociacao(${a.id})">
              <i class="ph ph-trash"></i>
            </button>
          </td>
        </tr>
      `).join('') : `<tr><td colspan="6" class="text-center text-secondary py-4">Nenhuma associação criada ainda.</td></tr>`;
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
    }
  }

  async function carregarAuditoria() {
    try {
      const [pendencias, regras] = await Promise.all([
        StocklyAPI.request('/assistente/lab/pendencias'),
        StocklyAPI.request('/assistente/lab/regras')
      ]);

      const tbP = document.getElementById('tbLabPendencias');
      if (tbP) {
        tbP.innerHTML = pendencias.length ? pendencias.map(p => `
          <tr>
            <td>
              <div class="fw-medium text-dark">${escHtml(p.pergunta)}</div>
              <div class="text-secondary" style="font-size:0.7rem;">${new Date(p.criado_em).toLocaleString('pt-BR')}</div>
            </td>
            <td class="text-secondary">${escHtml(p.usuario_nome || '-')}</td>
            <td class="text-end">
              <button type="button" class="btn btn-sm btn-outline-success py-0 px-2"
                onclick="LeilaLab.treinarPendencia(${p.id}, '${escAttr(p.pergunta)}', '${escAttr(p.resposta_texto || '')}')">
                <i class="ph ph-graduation-cap"></i> Treinar
              </button>
            </td>
          </tr>
        `).join('') : `<tr><td colspan="3" class="text-center text-secondary py-4">Nenhuma pergunta sem resposta na fila!</td></tr>`;
      }

      const tbR = document.getElementById('tbLabRegras');
      if (tbR) {
        tbR.innerHTML = regras.length ? regras.map(r => `
          <tr>
            <td>
              <div class="fw-medium text-dark">${escHtml(r.pergunta_original || '-')}</div>
              ${r.resposta_corrigida ? `<div class="text-secondary text-truncate" style="max-width:240px;font-size:0.72rem;">${escHtml(r.resposta_corrigida)}</div>` : ''}
            </td>
            <td>
              <span class="badge bg-light text-dark border">${escHtml(r.tipo_correcao)}</span>
              ${Array.isArray(r.dados?.variacoes_resposta) && r.dados.variacoes_resposta.length
                ? `<div class="mt-1"><span class="badge bg-success-subtle text-success">${r.dados.variacoes_resposta.length} variações</span></div>`
                : ''}
            </td>
            <td>${Number(r.usos || 0)}</td>
            <td class="text-end">
              <button type="button" class="btn btn-sm btn-light border text-danger"
                onclick="LeilaLab.removerRegra(${r.id})" title="Desativar regra">
                <i class="ph ph-trash"></i>
              </button>
            </td>
          </tr>
        `).join('') : `<tr><td colspan="4" class="text-center text-secondary py-4">Nenhuma regra ativa registrada.</td></tr>`;
      }
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
    }
  }

  // ==================== CHAT DE TESTE + RAIO-X ====================
  function limparChatLab() {
    const feed = document.getElementById('labChatMessages');
    if (!feed) return;
    feed.innerHTML = `<div class="stk-msg bot">Conversa limpa! Manda a próxima pergunta de teste.</div>`;
  }

  function adicionarMsgLab(html, isUser = false) {
    const feed = document.getElementById('labChatMessages');
    if (!feed) return;
    const div = document.createElement('div');
    div.className = `stk-msg ${isUser ? 'user' : 'bot'}`;
    div.innerHTML = html;
    feed.appendChild(div);
    feed.scrollTop = feed.scrollHeight;
  }

  async function enviarTesteChatLab(e) {
    e.preventDefault();
    const inp = document.getElementById('labChatInput');
    const pergunta = inp.value.trim();
    if (!pergunta) return;

    adicionarMsgLab(escHtml(pergunta), true);
    inp.value = '';
    inp.disabled = true;

    try {
      const data = await StocklyAPI.request('/assistente/chat', {
        method: 'POST',
        body: JSON.stringify({ pergunta, modo_lab: true })
      });

      const id = `lab_${++labMsgSeq}`;
      labMsgsMap.set(id, { pergunta, data });

      const dbg = data.debug_lab || {
        intencao: data.intencao,
        eh_comparacao: data.intencao === 'COMPARATIVO',
        respondida: data.encontrou_chapa !== false
      };

      let tabelaHtml = '';
      if (data.tabela?.linhas?.length) {
        tabelaHtml = `
          <div class="table-responsive mt-2">
            <table class="table table-sm table-bordered mb-0" style="font-size:0.74rem;">
              <thead class="table-light"><tr>${data.tabela.colunas.map(c => `<th>${escHtml(c)}</th>`).join('')}</tr></thead>
              <tbody>${data.tabela.linhas.slice(0, 8).map(l => `<tr>${l.map(v => `<td>${escHtml(v)}</td>`).join('')}</tr>`).join('')}</tbody>
            </table>
          </div>
        `;
      }

      const raioXHtml = `
        <div class="stk-lab-xray mt-2 pt-2 border-top">
          <div class="d-flex flex-wrap gap-1 mb-2">
            <span class="badge bg-dark-subtle text-dark">Intenção: ${escHtml(dbg.intencao || '-')}</span>
            <span class="badge ${dbg.eh_comparacao ? 'bg-primary-subtle text-primary' : 'bg-light text-secondary border'}">
              Comparação: ${dbg.eh_comparacao ? 'Sim' : 'Não'}
            </span>
            <span class="badge ${dbg.respondida ? 'bg-success-subtle text-success' : 'bg-danger-subtle text-danger'}">
              ${dbg.respondida ? 'Respondida' : 'Sem resposta'}
            </span>
          </div>
          <div class="d-flex flex-wrap gap-2">
            <button type="button" class="btn btn-outline-warning btn-sm py-0 px-2 d-inline-flex align-items-center gap-1"
              onclick="LeilaLab.carregarNoStudio('${id}')">
              <i class="ph-bold ph-wrench"></i> Corrigir / Treinar
            </button>
            <button type="button" class="btn btn-outline-success btn-sm py-0 px-2 d-inline-flex align-items-center gap-1"
              onclick="LeilaLab.aprovarRespostaLab('${id}')">
              <i class="ph-bold ph-check"></i> Aprovar
            </button>
          </div>
        </div>
      `;

      adicionarMsgLab(`<div>${formatarTexto(data.resposta || '')}</div>${tabelaHtml}${raioXHtml}`, false);
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
    } finally {
      inp.disabled = false;
      inp.focus();
    }
  }

  async function aprovarRespostaLab(msgKey) {
    const item = labMsgsMap.get(msgKey);
    if (!item) return;
    try {
      const res = await StocklyAPI.request('/assistente/feedback', {
        method: 'POST',
        body: JSON.stringify({
          chat_log_id: item.data.chat_log_id || null,
          pergunta_original: item.pergunta,
          resposta_anterior: item.data.resposta || '',
          intencao: item.data.intencao || null,
          status: 'APROVADA',
          tipo_correcao: 'APROVACAO'
        })
      });
      StocklyUI.toast('Resposta aprovada!', 'success');
      if (res.agradecimento_chat) adicionarMsgLab(formatarTexto(res.agradecimento_chat), false);
      carregarResumo();
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
    }
  }

  // ==================== STUDIO DE CORREÇÃO AVANÇADA ====================
  function atualizarUiStudio() {
    const ehComp = Boolean(document.getElementById('labStEhComparacao')?.checked);
    const criarNova = Boolean(document.getElementById('labStCriarEntidade')?.checked);

    document.getElementById('labStBlocoComparacao')?.classList.toggle('d-none', !ehComp);
    document.getElementById('labStEntidadeNovaWrap')?.classList.toggle('d-none', !criarNova);
    document.getElementById('labStEntidadeExistenteWrap')?.classList.toggle('d-none', criarNova);
  }

  function renderCampoValorTipadoStudio(valorInicial = null) {
    const tipo = document.getElementById('labStTipoDado')?.value || 'TEXT';
    const wrap = document.getElementById('labStValorDinamicoWrap');
    const opWrap = document.getElementById('labStSelectOpcoesWrap');
    if (!wrap) return;

    const valorAtual = valorInicial !== null
      ? valorInicial
      : (document.getElementById('labStValorDinamico')?.value || '');

    opWrap?.classList.toggle('d-none', tipo !== 'SELECT');

    if (tipo === 'DATE') {
      wrap.innerHTML = `
        <label class="form-label small fw-medium mb-1" for="labStValorDinamico">Data (Date)</label>
        <input type="date" id="labStValorDinamico" class="form-control form-control-sm" value="${escAttr(valorAtual)}">
      `;
    } else if (tipo === 'NUMBER') {
      wrap.innerHTML = `
        <label class="form-label small fw-medium mb-1" for="labStValorDinamico">Valor Numérico (Number)</label>
        <input type="number" step="any" id="labStValorDinamico" class="form-control form-control-sm"
          placeholder="Ex.: 2 ou 470" value="${escAttr(valorAtual)}">
      `;
    } else if (tipo === 'SELECT') {
      const opcoes = String(document.getElementById('labStSelectOpcoes')?.value || '')
        .split(/[,;\n]+/)
        .map(s => s.trim())
        .filter(Boolean);
      wrap.innerHTML = `
        <label class="form-label small fw-medium mb-1" for="labStValorDinamico">Valor Selecionado (Select)</label>
        <select id="labStValorDinamico" class="form-select form-select-sm">
          <option value="">${opcoes.length ? 'Selecione a opção...' : 'Digite as opções abaixo...'}</option>
          ${opcoes.map(op => `<option value="${escAttr(op)}" ${op === valorAtual ? 'selected' : ''}>${escHtml(op)}</option>`).join('')}
        </select>
      `;
    } else {
      wrap.innerHTML = `
        <label class="form-label small fw-medium mb-1" for="labStValorDinamico">Valor / Texto (Text)</label>
        <input type="text" id="labStValorDinamico" class="form-control form-control-sm"
          placeholder="Texto de referência (opcional)" value="${escAttr(valorAtual)}">
      `;
    }
  }

  function addLinhaAssocStudio() {
    const wrap = document.getElementById('labStAssocsWrap');
    if (!wrap) return;

    const row = document.createElement('div');
    row.className = 'row g-1 align-items-center lab-assoc-row';
    row.innerHTML = `
      <div class="col-4">
        <select class="form-select form-select-sm st-assoc-rel">
          ${RELACOES_OPT.map(([k, lbl]) => `<option value="${k}">${lbl}</option>`).join('')}
        </select>
      </div>
      <div class="col-4">
        <select class="form-select form-select-sm st-assoc-dest">
          <option value="">Entidade destino...</option>
          ${entidadesCache.map(e => `<option value="${e.id}">[${escHtml(e.classe)}] ${escHtml(e.nome)}</option>`).join('')}
        </select>
      </div>
      <div class="col-3">
        <input type="text" class="form-control form-control-sm st-assoc-val" placeholder="Valor / 2x">
      </div>
      <div class="col-1 text-end">
        <button type="button" class="btn btn-sm btn-link text-danger p-0" onclick="this.closest('.lab-assoc-row').remove()">
          <i class="ph ph-x"></i>
        </button>
      </div>
    `;
    wrap.appendChild(row);
  }

  function resetStudio() {
    document.getElementById('labStLogId').value = '';
    document.getElementById('labStRespAnterior').value = '';
    document.getElementById('labStPergunta').value = '';
    document.getElementById('labStClasse').value = 'ITEM';
    document.getElementById('labStSubtipo').value = '';
    document.getElementById('labStEhComparacao').checked = false;
    document.getElementById('labStTipoDado').value = 'TEXT';
    document.getElementById('labStSelectOpcoes').value = '';
    document.getElementById('labStCriarEntidade').checked = true;
    document.getElementById('labStEntidadeSelect').value = '';
    document.getElementById('labStEntidadeNome').value = '';
    document.getElementById('labStEntidadeApelidos').value = '';
    document.getElementById('labStEntidadeDesc').value = '';
    document.getElementById('labStCompEntidadeB').value = '';
    document.getElementById('labStCompNovaB').value = '';
    document.getElementById('labStAssocsWrap').innerHTML = '';
    document.getElementById('labStSalvarQa').checked = true;
    document.getElementById('labStRespostaCorreta').value = '';
    const inpVar = document.getElementById('labStVariacoes');
    if (inpVar) inpVar.value = '';
    document.getElementById('labStPalavrasChave').value = '';
    renderCampoValorTipadoStudio('');
    atualizarUiStudio();
  }

  function carregarNoStudio(msgKey) {
    const item = labMsgsMap.get(msgKey);
    if (!item) return;

    resetStudio();
    const { pergunta, data } = item;
    document.getElementById('labStLogId').value = data.chat_log_id || '';
    document.getElementById('labStRespAnterior').value = data.resposta || '';
    document.getElementById('labStPergunta').value = pergunta;

    const ehComp = data.intencao === 'COMPARATIVO' || /\b(compar|vs|versus|diferenca)\b/i.test(pergunta);
    document.getElementById('labStEhComparacao').checked = ehComp;

    if (/\bquem\s+(e|eh)\b/i.test(pergunta)) {
      document.getElementById('labStClasse').value = 'PESSOA';
    } else if (/\bfacas?\b/i.test(pergunta)) {
      document.getElementById('labStClasse').value = 'FACA';
    } else if (/\bchapas?\b/i.test(pergunta)) {
      document.getElementById('labStClasse').value = 'CHAPA';
    }

    atualizarUiStudio();
    document.getElementById('labStRespostaCorreta').focus();
    StocklyUI.toast('Pergunta carregada no Studio de Correção!', 'info', 2200);
  }

  function treinarPendencia(logId, pergunta, respostaAnterior) {
    document.querySelector('#labTabs [data-bs-target="#labTabChat"]')?.click();
    resetStudio();
    document.getElementById('labStLogId').value = logId || '';
    document.getElementById('labStRespAnterior').value = respostaAnterior || '';
    document.getElementById('labStPergunta').value = pergunta || '';
    document.getElementById('labStRespostaCorreta').focus();
  }

  function abrirNovaEntidadeNoStudio() {
    document.querySelector('#labTabs [data-bs-target="#labTabChat"]')?.click();
    resetStudio();
    document.getElementById('labStSalvarQa').checked = false;
    document.getElementById('labStEntidadeNome').focus();
  }

  function editarEntidadeNoStudio(id) {
    const e = entidadesCache.find(x => x.id === id);
    if (!e) return;
    document.querySelector('#labTabs [data-bs-target="#labTabChat"]')?.click();
    resetStudio();
    document.getElementById('labStPergunta').value = `Sobre ${e.nome}`;
    document.getElementById('labStClasse').value = e.classe || 'ITEM';
    document.getElementById('labStSubtipo').value = e.subtipo || '';
    document.getElementById('labStTipoDado').value = e.tipo_dado || 'TEXT';
    document.getElementById('labStSelectOpcoes').value = (e.opcoes_select || []).join(', ');
    document.getElementById('labStCriarEntidade').checked = false;
    document.getElementById('labStEntidadeSelect').value = String(e.id);
    document.getElementById('labStEntidadeApelidos').value = e.apelidos || '';
    document.getElementById('labStEntidadeDesc').value = e.descricao || '';
    document.getElementById('labStSalvarQa').checked = false;
    renderCampoValorTipadoStudio(e.valor_padrao || '');
    atualizarUiStudio();
  }

  async function previsualizarVariacoesStudio() {
    const respostaBase = document.getElementById('labStRespostaCorreta')?.value.trim();
    if (!respostaBase) {
      return StocklyUI.toast('Escreva primeiro a resposta ideal acima.', 'warning');
    }

    try {
      const res = await StocklyAPI.request('/assistente/lab/gerar-variacoes', {
        method: 'POST',
        body: JSON.stringify({
          pergunta_original: document.getElementById('labStPergunta')?.value.trim() || '',
          resposta_corrigida: respostaBase,
          classe: document.getElementById('labStClasse').value,
          subtipo: document.getElementById('labStSubtipo').value.trim(),
          tipo_dado: document.getElementById('labStTipoDado').value,
          valor_tipado: document.getElementById('labStValorDinamico')?.value || '',
          entidade_nome: document.getElementById('labStEntidadeNome').value.trim(),
          eh_comparacao: document.getElementById('labStEhComparacao').checked,
          variacoes_manuais: document.getElementById('labStVariacoes')?.value || ''
        })
      });

      const el = document.getElementById('labStVariacoes');
      if (el && Array.isArray(res.variacoes)) {
        el.value = res.variacoes.join('\n');
        StocklyUI.toast(`${res.variacoes.length} variações orgânicas prontas para revisar!`, 'info', 2500);
      }
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
    }
  }

  async function salvarTreinamentoStudio(e) {
    e.preventDefault();

    const associacoes = Array.from(document.querySelectorAll('#labStAssocsWrap .lab-assoc-row'))
      .map(r => ({
        tipo_relacao: r.querySelector('.st-assoc-rel').value,
        entidade_destino_id: Number(r.querySelector('.st-assoc-dest').value || 0),
        valor_relacao: r.querySelector('.st-assoc-val').value.trim()
      }))
      .filter(a => a.entidade_destino_id > 0);

    const payload = {
      chat_log_id: document.getElementById('labStLogId').value || null,
      pergunta_original: document.getElementById('labStPergunta').value.trim(),
      resposta_anterior: document.getElementById('labStRespAnterior').value,
      eh_comparacao: document.getElementById('labStEhComparacao').checked,
      comparacao_entidade_b_id: document.getElementById('labStCompEntidadeB').value || null,
      comparacao_entidade_b_nova: document.getElementById('labStCompNovaB').value.trim(),
      classe: document.getElementById('labStClasse').value,
      subtipo: document.getElementById('labStSubtipo').value.trim(),
      tipo_dado: document.getElementById('labStTipoDado').value,
      opcoes_select: document.getElementById('labStSelectOpcoes').value.trim(),
      valor_tipado: document.getElementById('labStValorDinamico')?.value || '',
      criar_nova_entidade: document.getElementById('labStCriarEntidade').checked,
      entidade_id: document.getElementById('labStEntidadeSelect').value || null,
      entidade_nome: document.getElementById('labStEntidadeNome').value.trim(),
      entidade_apelidos: document.getElementById('labStEntidadeApelidos').value.trim(),
      entidade_descricao: document.getElementById('labStEntidadeDesc').value.trim(),
      associacoes,
      salvar_qa_direto: document.getElementById('labStSalvarQa').checked,
      resposta_corrigida: document.getElementById('labStRespostaCorreta').value.trim(),
      variacoes_resposta: document.getElementById('labStVariacoes')?.value.trim() || '',
      palavras_chave: document.getElementById('labStPalavrasChave').value.trim()
    };

    if (!payload.entidade_nome && !payload.entidade_id && !payload.resposta_corrigida) {
      return StocklyUI.toast('Informe uma entidade ou escreva a resposta correta para salvar.', 'warning');
    }

    StocklyUI.setLoading('#labStudioCard', true, 'Salvando treinamento...');
    try {
      const res = await StocklyAPI.request('/assistente/lab/treinar-correcao', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      StocklyUI.toast(res.message || 'Treinamento salvo!', 'success');
      if (res.agradecimento_chat) {
        adicionarMsgLab(formatarTexto(res.agradecimento_chat), false);
      }
      resetStudio();
      await carregarTudo();
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
    } finally {
      StocklyUI.setLoading('#labStudioCard', false);
    }
  }

  async function salvarNovaAssociacao(e) {
    e.preventDefault();
    try {
      await StocklyAPI.request('/assistente/lab/associacoes', {
        method: 'POST',
        body: JSON.stringify({
          entidade_origem_id: Number(document.getElementById('labAssocOrigem').value),
          tipo_relacao: document.getElementById('labAssocTipo').value,
          entidade_destino_id: Number(document.getElementById('labAssocDestino').value),
          tipo_dado_relacao: document.getElementById('labAssocTipoDado').value,
          valor_relacao: document.getElementById('labAssocValor').value.trim()
        })
      });
      document.getElementById('labAssocValor').value = '';
      StocklyUI.toast('Associação criada!', 'success');
      await Promise.all([carregarAssociacoes(), carregarEntidades(), carregarResumo()]);
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
    }
  }

  async function removerEntidade(id, nome) {
    const { confirmed } = await StocklyUI.confirm({
      title: `Remover entidade "${nome}"?`,
      message: 'A entidade e seus vínculos deixarão de ser usados pela Leila.',
      variant: 'danger',
      confirmText: 'Remover'
    });
    if (!confirmed) return;
    await StocklyAPI.request(`/assistente/lab/entidades/${id}`, { method: 'DELETE' });
    StocklyUI.toast('Entidade removida.', 'info');
    await carregarTudo();
  }

  async function removerAssociacao(id) {
    await StocklyAPI.request(`/assistente/lab/associacoes/${id}`, { method: 'DELETE' });
    StocklyUI.toast('Associação removida.', 'info');
    await Promise.all([carregarAssociacoes(), carregarEntidades(), carregarResumo()]);
  }

  async function removerRegra(id) {
    await StocklyAPI.request(`/assistente/lab/regras/${id}`, { method: 'DELETE' });
    StocklyUI.toast('Regra desativada.', 'info');
    await Promise.all([carregarAuditoria(), carregarResumo()]);
  }

  return {
    verificarAcessoAdmin,
    temAcesso,
    abrirView,
    carregarTudo,
    carregarResumo,
    carregarEntidades,
    carregarAssociacoes,
    carregarAuditoria,
    limparChatLab,
    carregarNoStudio,
    aprovarRespostaLab,
    addLinhaAssocStudio,
    resetStudio,
    previsualizarVariacoesStudio,
    treinarPendencia,
    abrirNovaEntidadeNoStudio,
    editarEntidadeNoStudio,
    removerEntidade,
    removerAssociacao,
    removerRegra
  };
})();