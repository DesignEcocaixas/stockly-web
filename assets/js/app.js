window.StocklyApp = (() => {
  if (!StocklyAPI.getToken()) {
    window.location.href = 'index.html';
    return {};
  }

  let meta = { categorias: [], fornecedores: [], insumos: [] };
  let estoqueCache = [];
  let alertasCache = [];
  let estoqueCategoriaAtiva = '';
  let estoqueCategoriaInit = false;
  let comprasCache = [];
  const buscaGlobalCache = { estoque: [], compras: [], ts: 0, promise: null };
  let comprasPaginaAtual = 1;
  const COMPRAS_POR_PAGINA = 9;
  let comprasSortable = null;
  let arrastandoCompra = false;
  let ignorarCliqueLeilaFab = false;
  let envioImagens = [];
  let kpiModalState = { tipo: null, dados: [] };
  const relatoriosChat = new Map();
  let relatorioSeq = 0;
  const respostasChatMap = new Map();
  let respostaChatSeq = 0;

  let modalAjuste = null;
  let modalRec = null;
  let modalNovoPed = null;
  let modalDetalhePedido = null;
  let modalRelatorioCompras = null;
  const relatorioPedidosSel = new Set();
  let modalForn = null;
  let modalInsumo = null;
  let modalKpi = null;
  let modalEnsinar = null;
  let modalEnsinarChapa = null;
  let modalFeedbackLeila = null;
  let modalImagemLeila = null;
  let modalEnviarPed = null;
  let offcanvasAssist = null;

  let assistData = null;
  let assistFiltro = 'COMPRAR_AGORA';
  let chatPlaceholderLista = [
    'Qual chapa faz a caixa MALETA GG?',
    'Quantas chapas faz a CX RETANGULAR M?',
    'Qual a medida da chapa N45 CONJUGADA?',
    'Quais itens estão sem estoque?',
    'Pedidos em aberto',
    'Gerar Excel do estoque geral'
  ];
  let chatPlaceholderTimer = null;
  let chatPlaceholderFila = [];
  let chatPlaceholderUltima = '';
  let chatPlaceholderCarregado = false;
  let chatPlaceholderState = {
    frase: '',
    charIdx: 4,
    fase: 'digitando', // 'digitando' | 'pausa_cheia' | 'apagando' | 'pausa_vazia'
    piscadasRestantes: 0,
    cursorVisivel: true
  };
  let historicoChatCarregado = false;

  const escAttr = (str = '') =>
    String(str).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');

  const escHtml = (str = '') =>
    String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const isItemChapa = (item) =>
    item?.categoria_slug === 'chapas' || String(item?.categoria || '').trim().toLowerCase() === 'chapas';

  const ehMultiploMeio = (n) =>
    Number.isFinite(n) && n >= 0 && Math.abs(n * 2 - Math.round(n * 2)) < 1e-6;

  const fmtQtd = (valor, unidade = '') => {
    const num = Number(valor || 0);
    const ajustado = unidade === 'pallet' ? Math.round(num * 2) / 2 : num;
    return ajustado.toLocaleString('pt-BR', {
      maximumFractionDigits: unidade === 'pallet' ? 1 : 2
    });
  };

  const fmtDataBR = (iso) => {
    if (!iso) return '';
    const str = String(iso).slice(0, 10);
    const partes = str.split('-');
    if (partes.length !== 3) return str;
    return `${partes[2]}/${partes[1]}/${partes[0]}`;
  };

  const alertaBadge = (estado) => {
    const labels = { OK: 'OK', COMPRAR: 'Comprar', SEM_ESTOQUE: 'Sem Estoque' };
    const icons = { OK: 'ph-check-circle', COMPRAR: 'ph-warning', SEM_ESTOQUE: 'ph-x-circle' };
    return `<span class="badge-alerta ${estado}"><i class="ph-fill ${icons[estado]}"></i> ${labels[estado]}</span>`;
  };

  const statusPedidoBadge = (status) => {
    const map = {
      ABERTO: {
        cls: 'bg-warning-subtle text-warning-emphasis border border-warning-subtle',
        ico: 'ph-fill ph-truck',
        lbl: 'A CAMINHO'
      },
      PARCIAL: {
        cls: 'bg-info-subtle text-info-emphasis border border-info-subtle',
        ico: 'ph-fill ph-truck',
        lbl: 'PARCIAL'
      },
      CONCLUIDO: {
        cls: 'bg-success-subtle text-success border border-success-subtle',
        ico: 'ph-fill ph-check-circle',
        lbl: 'CONCLUÍDO'
      },
      CANCELADO: {
        cls: 'bg-danger-subtle text-danger border border-danger-subtle',
        ico: 'ph-fill ph-x-circle',
        lbl: 'CANCELADO'
      }
    };
    const cfg = map[status] || {
      cls: 'bg-secondary-subtle text-secondary',
      ico: 'ph ph-circle',
      lbl: status || '-'
    };
    return `<span class="badge ${cfg.cls} d-inline-flex align-items-center gap-1"><i class="${cfg.ico}"></i> ${cfg.lbl}</span>`;
  };

  const renderStepperCompra = (p) => {
    const st = p.status || 'ABERTO';
    const temPrevisao = Boolean(p.previsao_entrega);
    const isCancelado = st === 'CANCELADO';
    const isConcluido = st === 'CONCLUIDO';
    const isParcial = st === 'PARCIAL';
    const semPrevisao = st === 'ABERTO' && !temPrevisao;

    const pct = (isConcluido || isParcial) ? 100 : (semPrevisao ? 0 : 50);

    const spinnerHtml = `<span class="stk-step-spinner" role="status" aria-label="Em andamento">${'<span></span>'.repeat(12)}</span>`;

    const marcadorStep = (estado) => {
      if (estado === 'active') return spinnerHtml;
      if (estado === 'done') return '<i class="ph-bold ph-check"></i>';
      if (estado === 'canceled') return '<i class="ph-bold ph-x"></i>';
      return '<span class="stk-step-dot"></span>';
    };

    const steps = [
      {
        titulo: 'Pedido criado',
        sub: fmtDataBR(p.data_pedido) || '-',
        estado: semPrevisao ? 'active' : 'done',
        ico: semPrevisao ? 'ph-fill ph-clock' : 'ph-bold ph-check'
      },
      {
        titulo: 'A caminho',
        sub: isCancelado
          ? 'Cancelado'
          : (semPrevisao
            ? 'Sem previsão'
            : (isParcial ? 'Entrega parcial' : `Prev. ${fmtDataBR(p.previsao_entrega)}`)),
        estado: isCancelado
          ? 'canceled'
          : (semPrevisao ? 'pending' : ((isConcluido || isParcial) ? 'done' : 'active')),
        ico: isCancelado
          ? 'ph-bold ph-x'
          : (semPrevisao ? 'ph ph-truck' : ((isConcluido || isParcial) ? 'ph-bold ph-check' : 'ph-fill ph-truck'))
      },
      {
        titulo: 'Entregue',
        sub: isConcluido
          ? (fmtDataBR(p.data_entrega) || 'Finalizado')
          : (isParcial ? 'Aguardando saldo' : (isCancelado ? '—' : 'Aguardando')),
        estado: isConcluido ? 'done' : (isParcial ? 'active' : 'pending'),
        ico: isConcluido ? 'ph-bold ph-check' : (isParcial ? 'ph-fill ph-clock' : 'ph ph-package')
      }
    ];

    return `
      <div class="stk-stepper">
        <div class="stk-stepper-track">
          <div class="stk-stepper-fill ${isCancelado ? 'canceled' : ''}" style="width:${pct}%"></div>
        </div>
        ${steps.map(s => `
          <div class="stk-step ${s.estado}">
            <span class="stk-step-check"><i class="${s.ico}"></i></span>
            <div class="stk-step-info">
              <div class="stk-step-title">${s.titulo}</div>
              <div class="stk-step-sub">${s.sub}</div>
            </div>
            <span class="stk-step-num">${marcadorStep(s.estado)}</span>
          </div>
        `).join('')}
      </div>
    `;
  };

  function padronizarSelectsEstaticos() {
    const selQualidade = document.getElementById('insumoQualidade');
    if (selQualidade) {
      selQualidade.innerHTML = `
        <option value="">Selecione o material</option>
        <option value="NA">Não se aplica</option>
        <option value="PARDO">Pardo</option>
        <option value="BRANCO">Branco</option>
      `;
      selQualidade.required = true;
    }

    const selEnsinarTipo = document.getElementById('ensinarTipo');
    if (selEnsinarTipo) {
      selEnsinarTipo.innerHTML = `
        <option value="">Selecione o tipo</option>
        <option value="MATERIAL">Material / Modelo</option>
        <option value="FORNECEDOR">Fornecedor</option>
        <option value="MEDIDA">Medida</option>
        <option value="GERAL">Geral</option>
      `;
      selEnsinarTipo.required = true;
    }
  }

  async function init() {
    const initModal = (sel) => {
      const el = document.querySelector(sel);
      return el ? new bootstrap.Modal(el) : null;
    };

    modalAjuste = initModal('#modalAjusteEstoque');
    modalRec = initModal('#modalRecebimento');
    modalNovoPed = initModal('#modalNovoPedido');
    modalDetalhePedido = initModal('#modalDetalhePedido');
    modalRelatorioCompras = initModal('#modalRelatorioCompras');
    document.getElementById('relPedBusca')?.addEventListener('input', renderListaRelatorioCompras);
    document.getElementById('relPedStatus')?.addEventListener('change', renderListaRelatorioCompras);
    modalForn = initModal('#modalFornecedor');
    modalInsumo = initModal('#modalInsumo');
    modalKpi = initModal('#modalDetalheKpi');
    modalEnsinar = initModal('#modalEnsinarTermo');
    modalEnsinarChapa = initModal('#modalEnsinarChapa');
    modalFeedbackLeila = initModal('#modalFeedbackLeila');
    modalImagemLeila = initModal('#modalImagemLeila');
    modalEnviarPed = initModal('#modalEnviarPedido');

    const offEl = document.querySelector('#offcanvasAssistente');
    offcanvasAssist = offEl ? new bootstrap.Offcanvas(offEl) : null;
    offEl?.addEventListener('shown.bs.offcanvas', iniciarPlaceholderDinamicoChat);
    offEl?.addEventListener('hidden.bs.offcanvas', pararPlaceholderDinamicoChat);

    padronizarSelectsEstaticos();

    // Limpa o formulário de Novo Pedido sempre que o modal fecha
    document.getElementById('modalNovoPedido')?.addEventListener('hidden.bs.modal', resetNovoPedidoForm);

    let ultimaFotoTopoUrl = null;
    const renderUsuarioTopo = (u) => {
      const nome = u?.nome || 'Usuário';
      document.getElementById('topUserName').textContent = nome;
      document.getElementById('greetName').textContent = nome.split(' ')[0];

      const avatarEl = document.getElementById('topUserAvatar');
      if (!avatarEl) return;

      const url = u?.foto_url || null;
      if (url && url === ultimaFotoTopoUrl && avatarEl.querySelector('img')) return;
      ultimaFotoTopoUrl = url;

      avatarEl.innerHTML = '';
      if (!url) {
        avatarEl.innerHTML = '<i class="ph-fill ph-user-circle fs-4"></i>';
        return;
      }

      const img = document.createElement('img');
      img.src = url;
      img.alt = nome;
      img.className = 'stk-topbar-avatar-img';
      img.referrerPolicy = 'no-referrer';
      img.onerror = () => {
        console.warn('[Stockly Avatar] Falha ao carregar foto:', url);
        if (avatarEl.contains(img)) {
          ultimaFotoTopoUrl = null;
          avatarEl.innerHTML = '<i class="ph-fill ph-user-circle fs-4"></i>';
        }
      };
      avatarEl.appendChild(img);
    };

    const user = StocklyAPI.getUser();
    renderUsuarioTopo(user);
    document.getElementById('btnLogout').addEventListener('click', StocklyAPI.logout);

    // Busca foto e nome atualizados no Ecoflow sem exigir novo login
    StocklyAPI.request('/auth/me')
      .then(res => {
        const perfil = res?.user || res;
        if (!perfil?.id) return;
        renderUsuarioTopo(perfil);
        try {
          if (localStorage.getItem('stockly_user') !== null) {
            const salvo = StocklyAPI.getUser() || {};
            localStorage.setItem('stockly_user', JSON.stringify({ ...salvo, ...perfil }));
          }
        } catch { }
      })
      .catch(() => { });

    document.getElementById('btnAlertasTop')?.addEventListener('click', () => switchView('inicio'));

    document.querySelectorAll('#sidebarNav .stk-nav-btn, #mobileNavList .stk-nav-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const view = btn.dataset.view;
        if (!view) return;

        // Atualiza o estado ativo tanto na sidebar desktop quanto no menu mobile
        document.querySelectorAll('#sidebarNav .stk-nav-btn, #mobileNavList .stk-nav-btn').forEach(b => {
          b.classList.toggle('active', b.dataset.view === view);
        });

        // Troca a view exibida (mantenha a função que você já usa, ex.: switchView(view))
        switchView(view);
      });
    });

    // Filtros e formulários — Estoque e Compras
    document.getElementById('filtroEstoqueCategoria')?.addEventListener('change', (e) => {
      selecionarCategoriaEstoque(e.target.value);
    });
    ['filtroQualidade', 'filtroAlerta'].forEach(id => {
      document.getElementById(id)?.addEventListener('change', loadEstoque);
    });
    document.getElementById('filtroBusca').addEventListener('input', loadEstoque);
    document.getElementById('formAjusteEstoque').addEventListener('submit', salvarAjuste);
    document.getElementById('formRecebimento').addEventListener('submit', salvarRecebimento);
    document.getElementById('formNovoPedido').addEventListener('submit', salvarNovoPedido);

    ['filtroCompraCategoria', 'filtroCompraFornecedor', 'filtroCompraDataDe', 'filtroCompraDataAte'].forEach(id => {
      document.getElementById(id)?.addEventListener('change', () => {
        comprasPaginaAtual = 1;
        renderCompras();
      });
    });

    document.getElementById('formEnviarPedido')?.addEventListener('submit', enviarMensagemPedido);
    document.getElementById('envioCanalZap')?.addEventListener('change', alternarCanaisEnvio);
    document.getElementById('envioCanalEmail')?.addEventListener('change', alternarCanaisEnvio);
    document.getElementById('envioInputImgs')?.addEventListener('change', onSelecionarImagensEnvio);
    document.getElementById('envioEditor')?.addEventListener('paste', onColarImagemEditor);

    document.getElementById('btnAddLinhaPedido').addEventListener('click', () => addLinhaPedido());
    document.getElementById('pedCategoria').addEventListener('change', () => {
      document.getElementById('linhasPedido').innerHTML = '';
      addLinhaPedido();
    });

    // Busca interna do modal de KPIs
    document.getElementById('kpiModalBusca')?.addEventListener('input', renderConteudoKpi);

    // Filtros, Chat e Aprendizado do Assistente
    document.querySelectorAll('#assistFiltros button').forEach(btn => {
      btn.addEventListener('click', () => {
        assistFiltro = btn.dataset.filtro;
        document.querySelectorAll('#assistFiltros button').forEach(b => {
          b.className = b === btn ? 'btn btn-sm btn-dark' : 'btn btn-sm btn-outline-secondary';
        });
        renderAssistente();
      });
    });
    document.getElementById('formChatAssist')?.addEventListener('submit', enviarPerguntaChat);
    document.getElementById('chatInput')?.addEventListener('input', atualizarVisibilidadeChips);
    document.getElementById('formEnsinarTermo')?.addEventListener('submit', salvarSinonimo);
    document.getElementById('formEnsinarChapa')?.addEventListener('submit', salvarChapaCaixas);
    document.getElementById('ensinarTipo')?.addEventListener('change', atualizarSugestoesDestino);
    document.getElementById('formFeedbackLeila')?.addEventListener('submit', salvarFeedbackLeila);
    document.querySelectorAll('input[name="fbModo"]').forEach(r =>
      r.addEventListener('change', atualizarModoFeedbackLeila)
    );
    document.getElementById('fbTipoCorrecao')?.addEventListener('change', atualizarTipoCorrecaoLeila);
    document.getElementById('fbChapaAcao')?.addEventListener('change', atualizarTipoCorrecaoLeila);

    // Filtros e formulários — Suprimentos
    document.getElementById('formFornecedor').addEventListener('submit', salvarFornecedor);
    document.getElementById('formInsumo').addEventListener('submit', salvarInsumo);
    document.getElementById('filtroSupCategoria').addEventListener('change', renderInsumos);
    document.getElementById('filtroSupBusca').addEventListener('input', renderInsumos);
    document.getElementById('insumoCategoria').addEventListener('change', atualizarStepInsumoInicial);
    document.getElementById('insumoIniciarEstoque').addEventListener('change', (e) => {
      const ativo = e.target.checked;
      document.getElementById('camposEstoqueInicial').classList.toggle('d-none', !ativo);
      const emEdicao = Boolean(document.getElementById('insumoId')?.value);
      document.getElementById('wrapInsumoFornecedor')?.classList.toggle('d-none', !emEdicao && !ativo);
    });

    iniciarBotaoLeila();
    iniciarPesquisaGlobal();
    iniciarSwipeChatLeila();
    window.LeilaLab?.verificarAcessoAdmin();
    await loadMeta();
    await loadDashboard();
  }

  // Mantém o chat da Leila e o Laboratório alinhados quando o teclado virtual do tablet abre
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => {
      const chatEl = document.getElementById('chatMessages');
      if (chatEl && document.activeElement?.closest('#offcanvasAssistente')) {
        chatEl.scrollTop = chatEl.scrollHeight;
      }
      const labFeed = document.getElementById('labChatMessages');
      if (labFeed && document.activeElement?.closest('#labTabChat')) {
        labFeed.scrollTop = labFeed.scrollHeight;
      }
    });
  }

  function atualizarStepInsumoInicial() {
    const catId = Number(document.getElementById('insumoCategoria').value);
    const cat = meta.categorias.find(c => c.id === catId);
    const step = cat?.unidade_estoque === 'pallet' ? '0.5' : '0.01';
    const inpSaldo = document.getElementById('insumoSaldoIni');
    const inpMin = document.getElementById('insumoMinIni');
    if (inpSaldo) { inpSaldo.step = step; inpSaldo.min = '0'; }
    if (inpMin) { inpMin.step = step; inpMin.min = '0'; }
  }

  function switchView(view) {
    document.querySelectorAll('#sidebarNav .stk-nav-btn, #mobileNavList .stk-nav-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.view === view);
    });
    document.querySelectorAll('.stk-view').forEach(s => {
      s.classList.toggle('d-none', s.id !== `view-${view}`);
    });
    if (view === 'leila-lab' && !window.LeilaLab?.temAcesso()) {
      StocklyUI.toast('Acesso restrito a administradores do Ecoflow.', 'warning');
      return switchView('inicio');
    }
    if (view === 'inicio') loadDashboard();
    if (view === 'estoque') loadEstoque();
    if (view === 'compras') loadCompras();
    if (view === 'suprimentos') loadSuprimentos();
    if (view === 'leila-lab') window.LeilaLab?.abrirView();
  }

  function resetNovoPedidoForm() {
    const inpId = document.getElementById('pedId');
    const selCat = document.getElementById('pedCategoria');
    const selForn = document.getElementById('pedFornecedor');
    const inpData = document.getElementById('pedData');
    const inpPrev = document.getElementById('pedPrevisao');
    const inpObs = document.getElementById('pedObservacao');
    const titulo = document.getElementById('novoPedidoTitulo');
    const btnSalvar = document.getElementById('btnSalvarPedido');

    if (inpId) inpId.value = '';
    if (titulo) titulo.textContent = 'Novo Pedido de Compra';
    if (btnSalvar) btnSalvar.textContent = 'Salvar Pedido';
    if (selCat) {
      selCat.value = '';
      selCat.disabled = false;
    }
    if (selForn) selForn.value = '';
    if (inpData) inpData.value = new Date().toISOString().slice(0, 10);
    if (inpPrev) inpPrev.value = '';
    if (inpObs) inpObs.value = '';

    const wrap = document.getElementById('linhasPedido');
    if (wrap) {
      wrap.innerHTML = '';
      addLinhaPedido();
    }
  }

  async function loadMeta() {
    try {
      meta = await StocklyAPI.request('/cadastros/meta');

      if (!estoqueCategoriaInit) {
        const temChapas = meta.categorias.some(c => c.slug === 'chapas');
        estoqueCategoriaAtiva = temChapas ? 'chapas' : (meta.categorias[0]?.slug || '');
        estoqueCategoriaInit = true;
      } else if (estoqueCategoriaAtiva && !meta.categorias.some(c => c.slug === estoqueCategoriaAtiva)) {
        estoqueCategoriaAtiva = '';
      }
      renderSelectCategoriaEstoque();
      atualizarFiltrosPorCategoriaEstoque();

      document.getElementById('pedCategoria').innerHTML =
        `<option value="">Selecione a categoria</option>` +
        meta.categorias.map(c => `<option value="${c.id}">${c.nome}</option>`).join('');

      document.getElementById('pedFornecedor').innerHTML =
        `<option value="">Selecione o fornecedor</option>` +
        meta.fornecedores.map(f => `<option value="${f.id}">${escHtml(f.nome)}${f.categoria_principal ? ` (${escHtml(f.categoria_principal)})` : ''}</option>`).join('');

      const filtroCompCat = document.getElementById('filtroCompraCategoria');
      if (filtroCompCat) {
        const prevCat = filtroCompCat.value;
        filtroCompCat.innerHTML =
          `<option value="">Todas as matérias-primas</option>` +
          meta.categorias.map(c => `<option value="${c.id}">${escHtml(c.nome)}</option>`).join('');
        filtroCompCat.value = prevCat;
      }

      const filtroCompForn = document.getElementById('filtroCompraFornecedor');
      if (filtroCompForn) {
        const prevForn = filtroCompForn.value;
        filtroCompForn.innerHTML =
          `<option value="">Todos os fornecedores</option>` +
          meta.fornecedores.map(f => `<option value="${f.id}">${escHtml(f.nome)}${f.categoria_principal ? ` (${escHtml(f.categoria_principal)})` : ''}</option>`).join('');
        filtroCompForn.value = prevForn;
      }

      const fornCatSel = document.getElementById('fornCategoria');
      if (fornCatSel) {
        fornCatSel.innerHTML =
          `<option value="">Selecione a categoria principal (opcional)</option>` +
          meta.categorias.map(c => `<option value="${c.id}">${escHtml(c.nome)}</option>`).join('');
      }
      const insCatSel = document.getElementById('insumoCategoria');
      if (insCatSel) {
        insCatSel.innerHTML =
          `<option value="">Selecione a categoria</option>` +
          meta.categorias.map(c => `<option value="${c.id}">${escHtml(c.nome)}</option>`).join('');
      }
      const insFornSel = document.getElementById('insumoFornEstoque');
      if (insFornSel) {
        insFornSel.innerHTML =
          `<option value="">Selecione o fornecedor</option>` +
          meta.fornecedores.map(f => `<option value="${f.id}">${escHtml(f.nome)}${f.categoria_principal ? ` (${escHtml(f.categoria_principal)})` : ''}</option>`).join('');
      }

      buscaGlobalCache.ts = 0;
      resetNovoPedidoForm();
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
    }
  }

  function renderLinhaEstoque(item) {
    const chapa = isItemChapa(item);
    return `
      <tr class="stk-row-clickable" onclick="StocklyApp.abrirAjuste(${item.estoque_id})" title="Clique para ajustar o estoque">
        <td>
          ${item.material && item.material !== 'NA'
        ? `<span class="badge bg-light text-dark border">${escHtml(item.material)}</span>`
        : `<span class="text-secondary">${escHtml(item.categoria || '-')}</span>`}
        </td>
        <td class="fw-semibold">${escHtml(item.medida || '-')}</td>
        <td>${escHtml(item.modelo || '-')}</td>
        <td>${escHtml(item.fornecedor || '-')}</td>
        <td class="fw-semibold">${fmtQtd(item.saldo_atual, item.unidade_estoque)} <span class="text-secondary fw-normal">${escHtml(item.unidade_estoque || '')}</span></td>
        <td>${fmtQtd(item.estoque_minimo, item.unidade_estoque)}</td>
        <td>
          ${chapa && item.qtd_chapas !== null && item.qtd_chapas !== undefined
        ? `<span class="fw-semibold">${Number(item.qtd_chapas).toLocaleString('pt-BR')}</span>`
        : '<span class="text-secondary">-</span>'}
        </td>
        <td>${alertaBadge(item.estado_alerta)}</td>
        <td class="text-end">
          <button type="button" class="btn btn-sm btn-light border"
            onclick="event.stopPropagation(); StocklyApp.abrirAjuste(${item.estoque_id})">
            <i class="ph ph-sliders-horizontal"></i>
          </button>
        </td>
      </tr>
    `;
  }

  // ==================== INÍCIO (DASHBOARD) ====================
  async function loadDashboard() {
    StocklyUI.setLoading('#alertasCard', true, 'Carregando alertas...');
    try {
      const data = await StocklyAPI.request('/dashboard/resumo');
      document.getElementById('kpiPallets').textContent =
        fmtQtd(data.kpisEstoque.total_pallets_chapas, 'pallet');
      document.getElementById('kpiCompras').textContent = data.kpisCompras.pedidos_abertos || 0;
      document.getElementById('kpiComprar').textContent = data.kpisEstoque.comprar || 0;
      document.getElementById('kpiSemEstoque').textContent = data.kpisEstoque.sem_estoque || 0;

      renderKpiDetalhes(data);

      const totalAlertas = (data.kpisEstoque.comprar || 0) + (data.kpisEstoque.sem_estoque || 0);
      const badge = document.getElementById('badgeAlertasTop');
      badge.textContent = totalAlertas;
      badge.classList.toggle('d-none', totalAlertas === 0);

      const fabBadge = document.getElementById('fabAssistBadge');
      if (fabBadge) {
        fabBadge.textContent = totalAlertas;
        fabBadge.classList.toggle('d-none', totalAlertas === 0);
      }

      alertasCache = data.alertasCriticos || [];
      const tb = document.getElementById('tbAlertas');
      tb.innerHTML = alertasCache.length
        ? alertasCache.map(renderLinhaEstoque).join('')
        : `<tr><td colspan="9" class="text-center text-secondary py-4">Nenhum item em alerta no momento.</td></tr>`;
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
    } finally {
      StocklyUI.setLoading('#alertasCard', false);
    }
  }

  function renderBarraKpi({ label, metaHtml, pct, cor, title = '' }) {
    const largura = Math.max(0, Math.min(100, Math.round(pct || 0)));
    return `
      <div class="stk-kpi-bar-item" title="${escAttr(title)}">
        <div class="stk-kpi-bar-head">
          <span class="stk-kpi-bar-label">${escHtml(label)}</span>
          <span class="stk-kpi-bar-meta">${metaHtml}</span>
        </div>
        <div class="stk-kpi-track">
          <div class="stk-kpi-fill ${cor}" style="width:${largura}%"></div>
        </div>
      </div>
    `;
  }

  function renderKpiDetalhes(data) {
    const det = data.detalhes || {};
    const categorias = det.categorias || [];
    const chapasQual = det.chapasQualidade || [];
    const comprasCat = det.comprasPorCategoria || [];

    // 1. Chapas em Estoque (Pardo x Branco)
    const elChapas = document.getElementById('kpiDetailChapas');
    if (elChapas) {
      if (chapasQual.length) {
        const labelsQual = { PARDO: 'Pardo', BRANCO: 'Branco', NA: 'Geral' };
        elChapas.innerHTML = chapasQual.map(q => {
          const total = Number(q.total_itens || 0);
          const comSaldo = Number(q.com_saldo || 0);
          const pallets = fmtQtd(q.total_pallets, 'pallet');
          const pct = total > 0 ? (comSaldo / total) * 100 : 0;
          const nome = labelsQual[q.material] || q.material;
          return renderBarraKpi({
            label: `${nome} (${comSaldo}/${total})`,
            metaHtml: `<strong>${pallets}</strong> pl`,
            pct,
            cor: 'green',
            title: `${nome}: ${comSaldo} de ${total} posições com saldo (${pallets} pallets)`
          });
        }).join('');
      } else {
        elChapas.innerHTML = `<div class="stk-kpi-bar-empty">Sem posições de chapas cadastradas.</div>`;
      }
    }

    // 2. Compras em Aberto (por categoria + alerta de atraso)
    const elCompras = document.getElementById('kpiDetailCompras');
    if (elCompras) {
      const totalAbertos = Number(data.kpisCompras?.pedidos_abertos || 0);
      const atrasados = Number(data.kpisCompras?.atrasados || 0);
      if (totalAbertos > 0 && comprasCat.length) {
        const top = comprasCat.slice(0, 3);
        const extras = comprasCat.length - top.length;
        elCompras.innerHTML = top.map(c => {
          const qtd = Number(c.total_pedidos || 0);
          const atr = Number(c.atrasados || 0);
          const pct = (qtd / totalAbertos) * 100;
          return renderBarraKpi({
            label: c.categoria,
            metaHtml: `<strong>${qtd}</strong> ${qtd === 1 ? 'pedido' : 'pedidos'}${atr > 0 ? ` <span class="text-danger">(${atr} atr.)</span>` : ''}`,
            pct,
            cor: atr > 0 ? 'red' : 'blue',
            title: `${c.categoria}: ${qtd} pedido(s) em aberto${atr > 0 ? `, ${atr} atrasado(s)` : ''}`
          });
        }).join('') +
          (extras > 0 ? `<div class="stk-kpi-bar-empty">+${extras} outra(s) categoria(s)</div>` : '') +
          (atrasados > 0 ? `<div class="stk-kpi-bar-empty text-danger fw-medium"><i class="ph-fill ph-clock-countdown"></i> ${atrasados} pedido(s) com entrega atrasada</div>` : '');
      } else {
        elCompras.innerHTML = `<div class="stk-kpi-bar-empty"><i class="ph-fill ph-check-circle text-success"></i> Nenhum pedido pendente</div>`;
      }
    }

    // 3. Abaixo do Mínimo (Total categoria vs abaixo do mínimo)
    const elComprar = document.getElementById('kpiDetailComprar');
    if (elComprar) {
      const emAlerta = categorias
        .filter(c => Number(c.comprar) > 0)
        .sort((a, b) => Number(b.comprar) - Number(a.comprar));

      if (emAlerta.length) {
        const top = emAlerta.slice(0, 3);
        const extras = emAlerta.length - top.length;
        elComprar.innerHTML = top.map(c => {
          const total = Number(c.total_itens || 0);
          const qtd = Number(c.comprar || 0);
          const pct = total > 0 ? (qtd / total) * 100 : 0;
          return renderBarraKpi({
            label: `${c.categoria} (Total ${total})`,
            metaHtml: `<strong>${qtd}</strong> abaixo`,
            pct,
            cor: 'amber',
            title: `Total ${c.categoria}: ${total} | Abaixo do mínimo: ${qtd} (${Math.round(pct)}%)`
          });
        }).join('') + (extras > 0 ? `<div class="stk-kpi-bar-empty">+${extras} categoria(s) — clique para ver tudo</div>` : '');
      } else {
        elComprar.innerHTML = `<div class="stk-kpi-bar-empty"><i class="ph-fill ph-check-circle text-success"></i> Tudo acima do mínimo</div>`;
      }
    }

    // 4. Sem Estoque (Total categoria vs sem estoque)
    const elSem = document.getElementById('kpiDetailSemEstoque');
    if (elSem) {
      const zerados = categorias
        .filter(c => Number(c.sem_estoque) > 0)
        .sort((a, b) => Number(b.sem_estoque) - Number(a.sem_estoque));

      if (zerados.length) {
        const top = zerados.slice(0, 3);
        const extras = zerados.length - top.length;
        elSem.innerHTML = top.map(c => {
          const total = Number(c.total_itens || 0);
          const qtd = Number(c.sem_estoque || 0);
          const pct = total > 0 ? (qtd / total) * 100 : 0;
          return renderBarraKpi({
            label: `${c.categoria} (Total ${total})`,
            metaHtml: `<strong>${qtd}</strong> sem estoque`,
            pct,
            cor: 'red',
            title: `Total ${c.categoria}: ${total} | Sem estoque: ${qtd} (${Math.round(pct)}%)`
          });
        }).join('') + (extras > 0 ? `<div class="stk-kpi-bar-empty">+${extras} categoria(s) — clique para ver tudo</div>` : '');
      } else {
        elSem.innerHTML = `<div class="stk-kpi-bar-empty"><i class="ph-fill ph-check-circle text-success"></i> Nenhum item zerado</div>`;
      }
    }
  }

  // ==================== MODAL DETALHE DOS KPIs ====================
  const KPI_CONFIG = {
    chapas: {
      titulo: 'Chapas em Estoque',
      subtitulo: 'Posições com saldo disponível em pallets (Pardo e Branco)',
      icone: '<i class="ph-fill ph-cube text-success"></i>',
      destino: 'estoque',
      destinoLabel: 'Ir para Estoque'
    },
    compras: {
      titulo: 'Compras em Aberto',
      subtitulo: 'Pedidos aguardando entrega total ou parcial',
      icone: '<i class="ph-fill ph-shopping-cart text-primary"></i>',
      destino: 'compras',
      destinoLabel: 'Ir para Compras'
    },
    comprar: {
      titulo: 'Itens Abaixo do Mínimo',
      subtitulo: 'Insumos que atingiram ou ficaram abaixo do estoque mínimo',
      icone: '<i class="ph-fill ph-warning text-warning"></i>',
      destino: 'estoque',
      destinoLabel: 'Ir para Estoque'
    },
    sem_estoque: {
      titulo: 'Itens Sem Estoque',
      subtitulo: 'Insumos com saldo zerado que exigem reposição imediata',
      icone: '<i class="ph-fill ph-x-circle text-danger"></i>',
      destino: 'estoque',
      destinoLabel: 'Ir para Estoque'
    }
  };

  async function abrirDetalheKpi(tipo) {
    const cfg = KPI_CONFIG[tipo];
    if (!cfg || !modalKpi) return;

    document.getElementById('kpiModalIcone').innerHTML = cfg.icone;
    document.getElementById('kpiModalTitulo').textContent = cfg.titulo;
    document.getElementById('kpiModalSubtitulo').textContent = cfg.subtitulo;
    document.getElementById('kpiModalBusca').value = '';
    document.getElementById('kpiModalResumo').innerHTML = '';
    document.getElementById('kpiModalConteudo').innerHTML = '';

    const btnIr = document.getElementById('kpiModalBtnIrPara');
    btnIr.innerHTML = `<i class="ph ph-arrow-square-out"></i> ${cfg.destinoLabel}`;
    btnIr.onclick = () => {
      modalKpi.hide();
      switchView(cfg.destino);
    };

    kpiModalState = { tipo, dados: [] };
    modalKpi.show();
    StocklyUI.setLoading('#kpiModalBody', true, 'Carregando informações...');

    try {
      if (tipo === 'chapas') {
        const rows = await StocklyAPI.request('/estoque?categoria=chapas');
        const comSaldo = rows
          .filter(r => Number(r.saldo_atual) > 0)
          .sort((a, b) => Number(b.saldo_atual) - Number(a.saldo_atual));

        estoqueCache = rows;
        kpiModalState.dados = comSaldo;

        const totalPardo = comSaldo
          .filter(r => r.material === 'PARDO')
          .reduce((acc, r) => acc + Number(r.saldo_atual), 0);
        const totalBranco = comSaldo
          .filter(r => r.material === 'BRANCO')
          .reduce((acc, r) => acc + Number(r.saldo_atual), 0);

        document.getElementById('kpiModalResumo').innerHTML = `
          <span class="badge bg-light text-dark border px-3 py-2">Posições com saldo: <strong>${comSaldo.length}</strong></span>
          <span class="badge bg-light text-dark border px-3 py-2">Pardo: <strong>${fmtQtd(totalPardo, 'pallet')} pallets</strong></span>
          <span class="badge bg-light text-dark border px-3 py-2">Branco: <strong>${fmtQtd(totalBranco, 'pallet')} pallets</strong></span>
        `;
      } else if (tipo === 'compras') {
        const pedidos = await StocklyAPI.request('/compras');
        const abertos = pedidos.filter(p => ['ABERTO', 'PARCIAL'].includes(p.status));
        kpiModalState.dados = abertos;

        const hoje = new Date().toISOString().slice(0, 10);
        const atrasados = abertos.filter(
          p => p.previsao_entrega && p.previsao_entrega.slice(0, 10) < hoje
        ).length;

        document.getElementById('kpiModalResumo').innerHTML = `
          <span class="badge bg-warning-subtle text-warning-emphasis px-3 py-2">Pedidos em aberto: <strong>${abertos.length}</strong></span>
          ${atrasados > 0 ? `<span class="badge bg-danger-subtle text-danger px-3 py-2">Atrasados: <strong>${atrasados}</strong></span>` : ''}
        `;
      } else if (tipo === 'comprar' || tipo === 'sem_estoque') {
        const alertaParam = tipo === 'comprar' ? 'COMPRAR' : 'SEM_ESTOQUE';
        const rows = await StocklyAPI.request(`/estoque?alerta=${alertaParam}`);
        estoqueCache = rows;
        kpiModalState.dados = rows;

        const qtdChapas = rows.filter(r => isItemChapa(r)).length;
        const qtdOutros = rows.length - qtdChapas;

        document.getElementById('kpiModalResumo').innerHTML = `
          <span class="badge bg-light text-dark border px-3 py-2">Total: <strong>${rows.length}</strong></span>
          <span class="badge bg-light text-dark border px-3 py-2">Chapas: <strong>${qtdChapas}</strong></span>
          <span class="badge bg-light text-dark border px-3 py-2">Demais insumos: <strong>${qtdOutros}</strong></span>
        `;
      }

      renderConteudoKpi();
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
      document.getElementById('kpiModalConteudo').innerHTML =
        `<div class="text-center text-danger py-4 small">Não foi possível carregar os dados.</div>`;
    } finally {
      StocklyUI.setLoading('#kpiModalBody', false);
    }
  }

  function renderConteudoKpi() {
    const { tipo, dados } = kpiModalState;
    const termo = document.getElementById('kpiModalBusca').value.trim().toLowerCase();
    const container = document.getElementById('kpiModalConteudo');

    if (tipo === 'compras') {
      const filtrados = dados.filter(p => {
        if (!termo) return true;
        const itensTxt = (p.itens || []).map(i => `${i.medida || ''} ${i.modelo}`).join(' ');
        return `${p.codigo_pedido || ''} ${p.fornecedor} ${p.categoria} ${itensTxt}`.toLowerCase().includes(termo);
      });

      if (!filtrados.length) {
        container.innerHTML = `<div class="text-center text-secondary py-5 small">Nenhum pedido em aberto encontrado.</div>`;
        return;
      }

      const hoje = new Date().toISOString().slice(0, 10);
      container.innerHTML = `<div class="d-flex flex-column gap-3">` + filtrados.map(p => {
        const atrasado = p.previsao_entrega && p.previsao_entrega.slice(0, 10) < hoje;
        return `
          <div class="border rounded-3 p-3">
            <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
              <div>
                <span class="fw-bold">${p.codigo_pedido || '#' + p.id}</span> •
                <span class="fw-semibold">${p.fornecedor}</span>
                <span class="badge bg-light text-dark border ms-1">${p.categoria}</span>
              </div>
              <div class="small d-flex flex-wrap align-items-center gap-2">
                <span class="text-secondary">Pedido: ${fmtDataBR(p.data_pedido)}</span>
                <span class="text-secondary">|</span>
                <span class="${atrasado ? 'text-danger fw-semibold' : 'text-secondary'}">
                  Prev.: ${fmtDataBR(p.previsao_entrega) || 'A definir'}${atrasado ? ' (Atrasado)' : ''}
                </span>
                ${statusPedidoBadge(p.status)}
              </div>
            </div>
            <div class="table-responsive">
              <table class="table table-sm align-middle mb-0 small">
                <thead class="table-light">
                  <tr>
                    <th>Insumo</th>
                    <th>Pedido</th>
                    <th>Recebido</th>
                    <th>Status</th>
                    <th class="text-end">Ação</th>
                  </tr>
                </thead>
                <tbody>
                  ${(p.itens || []).map(it => {
          const desc = `${it.medida || ''} ${it.modelo}`.trim();
          const pedida = Number(it.qtd_pedida || 0);
          const recebida = Number(it.qtd_recebida || 0);
          const bloqueado =
            p.status === 'CANCELADO' ||
            ['ENTREGUE', 'SEM_SALDO', 'CANCELADO'].includes(it.status_item) ||
            (pedida > 0 && recebida >= pedida);

          return `
                      <tr>
                        <td><strong>${it.medida || ''}</strong> ${it.modelo} ${it.material !== 'NA' ? '(' + it.material + ')' : ''}</td>
                        <td>${pedida.toLocaleString('pt-BR')} ${p.unidade_compra}</td>
                        <td>${recebida.toLocaleString('pt-BR')} ${p.unidade_compra}</td>
                        <td>${statusItemPedidoBadge(it.status_item)}</td>
                        <td class="text-end">
                          ${bloqueado
              ? `<button type="button" class="btn btn-sm btn-outline-secondary py-0 px-2" disabled
                                 title="Item já finalizado ou totalmente recebido">
                                 <i class="ph ph-check-circle"></i> Dar Entrada
                               </button>`
              : `<button type="button" class="btn btn-sm btn-outline-success py-0 px-2"
                                 onclick="StocklyApp.abrirRecebimentoDoKpi(${it.id}, '${escAttr(desc)}', '${escAttr(p.unidade_compra)}', '${escAttr(p.unidade_estoque)}', ${pedida}, ${recebida})">
                                 <i class="ph ph-package"></i> Dar Entrada
                               </button>`}
                        </td>
                      </tr>
                    `;
        }).join('')}
                </tbody>
              </table>
            </div>
          </div>
        `;
      }).join('') + `</div>`;
      return;
    }

    const filtrados = dados.filter(item => {
      if (!termo) return true;
      const txt = `${item.categoria} ${item.material} ${item.medida || ''} ${item.modelo} ${item.fornecedor}`.toLowerCase();
      return txt.includes(termo);
    });

    if (!filtrados.length) {
      container.innerHTML = `<div class="text-center text-secondary py-5 small">Nenhum item encontrado nesta categoria.</div>`;
      return;
    }

    container.innerHTML = `
      <div class="table-responsive">
        <table class="table table-hover align-middle mb-0 small">
          <thead class="table-light">
            <tr>
              <th>Material</th>
              <th>Medida</th>
              <th>Tamanho</th>
              <th>Fornecedor</th>
              <th>Saldo(Pallet)</th>
              <th>Mín.(Pallet)</th>
              <th>Chapas</th>
              <th>Status</th>
              <th class="text-end">Editar</th>
            </tr>
          </thead>
          <tbody>
            ${filtrados.map(item => `
              <tr>
                <td>
                  ${item.material && item.material !== 'NA'
        ? `<span class="badge bg-light text-dark border">${escHtml(item.material)}</span>`
        : `<span class="text-secondary">${escHtml(item.categoria || '-')}</span>`}
                </td>
                <td class="fw-semibold">${escHtml(item.medida || '-')}</td>
                <td>${escHtml(item.modelo || '-')}</td>
                <td>${escHtml(item.fornecedor || '-')}</td>
                <td class="fw-semibold">${fmtQtd(item.saldo_atual, item.unidade_estoque)} <span class="text-secondary fw-normal">${escHtml(item.unidade_estoque || '')}</span></td>
                <td>${fmtQtd(item.estoque_minimo, item.unidade_estoque)}</td>
                <td>
                  ${isItemChapa(item) && item.qtd_chapas !== null && item.qtd_chapas !== undefined
        ? `<span class="fw-semibold">${Number(item.qtd_chapas).toLocaleString('pt-BR')}</span>`
        : '<span class="text-secondary">-</span>'}
                </td>
                <td>${alertaBadge(item.estado_alerta)}</td>
                <td class="text-end">
                  <button class="btn btn-sm btn-outline-success py-0 px-2" onclick="StocklyApp.abrirAjusteDoKpi(${item.estoque_id})">
                    <i class="ph ph-sliders-horizontal"></i>
                  </button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function abrirAjusteDoKpi(estoqueId) {
    modalKpi.hide();
    abrirAjuste(estoqueId);
  }

  function abrirRecebimentoDoKpi(itemId, desc, unCompra, unEstoque, pedida, recebida) {
    modalKpi.hide();
    abrirRecebimento(itemId, desc, unCompra, unEstoque, pedida, recebida);
  }

  // ==================== ESTOQUE ====================
  function renderSelectCategoriaEstoque() {
    const sel = document.getElementById('filtroEstoqueCategoria');
    if (!sel) return;

    sel.innerHTML =
      meta.categorias.map(c => `<option value="${escAttr(c.slug)}">${escHtml(c.nome)}</option>`).join('') +
      `<option value="">Todas as Categorias</option>`;

    sel.value = estoqueCategoriaAtiva;
  }

  function atualizarFiltrosPorCategoriaEstoque() {
    const selQual = document.getElementById('filtroQualidade');
    const inpBusca = document.getElementById('filtroBusca');
    const mostrarMaterial = estoqueCategoriaAtiva === 'chapas' || estoqueCategoriaAtiva === '';

    if (selQual) {
      selQual.classList.toggle('d-none', !mostrarMaterial);
      if (!mostrarMaterial) selQual.value = '';
    }

    if (inpBusca) {
      if (estoqueCategoriaAtiva === 'chapas') {
        inpBusca.placeholder = 'Buscar medida, tamanho ou fornecedor...';
      } else if (estoqueCategoriaAtiva === '') {
        inpBusca.placeholder = 'Buscar medida, modelo, insumo...';
      } else {
        inpBusca.placeholder = 'Buscar item, embalagem ou fornecedor...';
      }
    }
  }

  function selecionarCategoriaEstoque(slug = '') {
    estoqueCategoriaAtiva = slug;
    const sel = document.getElementById('filtroEstoqueCategoria');
    if (sel) sel.value = slug;
    atualizarFiltrosPorCategoriaEstoque();
    loadEstoque();
  }

  function renderCabecalhoEstoque() {
    const thead = document.getElementById('theadEstoque');
    if (!thead) return 9;

    // Modo 1: Chapas (padrão com Material, Tamanho, Pallets e Chapas)
    if (estoqueCategoriaAtiva === 'chapas') {
      const cat = meta.categorias.find(c => c.slug === 'chapas');
      const un = cat?.unidade_estoque || 'pallet';
      thead.innerHTML = `
        <tr>
          <th>Material</th>
          <th>Medida</th>
          <th>Tamanho</th>
          <th>Fornecedor</th>
          <th>Saldo (${escHtml(un)})</th>
          <th>Mínimo (${escHtml(un)})</th>
          <th>Chapas</th>
          <th>Status</th>
          <th class="text-end">Editar</th>
        </tr>
      `;
      return 9;
    }

    // Modo 2: Outra categoria específica (Tintas, Fitas, Filme Stretch, etc.)
    if (estoqueCategoriaAtiva) {
      const cat = meta.categorias.find(c => c.slug === estoqueCategoriaAtiva);
      const unEst = cat?.unidade_estoque || 'un';
      const unComp = cat?.unidade_compra || unEst;
      thead.innerHTML = `
        <tr>
          <th>Insumo / Modelo</th>
          <th>Embalagem / Medida</th>
          <th>Fornecedor</th>
          <th>Saldo (${escHtml(unEst)})</th>
          <th>Mínimo (${escHtml(unEst)})</th>
          <th>Sug. Compra (${escHtml(unComp)})</th>
          <th>Status</th>
          <th class="text-end">Editar</th>
        </tr>
      `;
      return 8;
    }

    // Modo 3: Todos os insumos misturados
    thead.innerHTML = `
      <tr>
        <th>Categoria / Mat.</th>
        <th>Medida / Emb.</th>
        <th>Item / Tamanho</th>
        <th>Fornecedor</th>
        <th>Saldo</th>
        <th>Mínimo</th>
        <th>Chapas</th>
        <th>Status</th>
        <th class="text-end">Editar</th>
      </tr>
    `;
    return 9;
  }

  function renderLinhaOutroInsumo(item) {
    return `
      <tr class="stk-row-clickable" onclick="StocklyApp.abrirAjuste(${item.estoque_id})" title="Clique para ajustar o estoque">
        <td>
          <div class="fw-semibold">${escHtml(item.modelo || '-')}</div>
          ${item.observacao ? `<div class="text-secondary" style="font-size:0.74rem;">${escHtml(item.observacao)}</div>` : ''}
        </td>
        <td>${escHtml(item.medida || '-')}</td>
        <td>${escHtml(item.fornecedor || '-')}</td>
        <td class="fw-semibold">${fmtQtd(item.saldo_atual, item.unidade_estoque)} <span class="text-secondary fw-normal">${escHtml(item.unidade_estoque || '')}</span></td>
        <td>${fmtQtd(item.estoque_minimo, item.unidade_estoque)} <span class="text-secondary fw-normal">${escHtml(item.unidade_estoque || '')}</span></td>
        <td>
          ${item.qtd_sugerida_compra
        ? `${Number(item.qtd_sugerida_compra).toLocaleString('pt-BR')} <span class="text-secondary">${escHtml(item.unidade_compra || '')}</span>`
        : '<span class="text-secondary">-</span>'}
        </td>
        <td>${alertaBadge(item.estado_alerta)}</td>
        <td class="text-end">
          <button type="button" class="btn btn-sm btn-light border"
            onclick="event.stopPropagation(); StocklyApp.abrirAjuste(${item.estoque_id})">
            <i class="ph ph-sliders-horizontal"></i>
          </button>
        </td>
      </tr>
    `;
  }

  async function loadEstoque() {
    StocklyUI.setLoading('#estoqueCard', true, 'Consultando estoque...');
    try {
      const qs = new URLSearchParams({
        categoria: estoqueCategoriaAtiva,
        material: document.getElementById('filtroQualidade')?.value || '',
        alerta: document.getElementById('filtroAlerta')?.value || '',
        busca: document.getElementById('filtroBusca')?.value || ''
      });
      estoqueCache = await StocklyAPI.request(`/estoque?${qs.toString()}`);
      const totalCols = renderCabecalhoEstoque();
      const tb = document.getElementById('tbEstoque');

      const usarOutroLayout = Boolean(estoqueCategoriaAtiva && estoqueCategoriaAtiva !== 'chapas');
      const renderFn = usarOutroLayout ? renderLinhaOutroInsumo : renderLinhaEstoque;

      tb.innerHTML = estoqueCache.length
        ? estoqueCache.map(renderFn).join('')
        : `<tr><td colspan="${totalCols}" class="text-center text-secondary py-4">Nenhum item encontrado.</td></tr>`;
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
    } finally {
      StocklyUI.setLoading('#estoqueCard', false);
    }
  }

  function abrirAjuste(estoqueId) {
    const item = estoqueCache.find(x => x.estoque_id === estoqueId)
      || alertasCache.find(x => x.estoque_id === estoqueId)
      || buscaGlobalCache.estoque.find(x => x.estoque_id === estoqueId);
    if (!item) return;

    const isPallet = item.unidade_estoque === 'pallet';
    const stepVal = isPallet ? '0.5' : '0.01';
    const inpSaldo = document.getElementById('ajusteSaldo');
    const inpMin = document.getElementById('ajusteMinimo');

    inpSaldo.step = stepVal;
    inpSaldo.min = '0';
    inpMin.step = stepVal;
    inpMin.min = '0';

    const isChapa = isItemChapa(item);
    const chapasWrap = document.getElementById('ajusteChapasWrap');
    const inpChapas = document.getElementById('ajusteChapas');

    document.getElementById('ajusteId').value = item.estoque_id;
    document.getElementById('ajusteId').dataset.unidade = item.unidade_estoque || '';
    document.getElementById('ajusteId').dataset.isChapa = isChapa ? '1' : '0';

    if (chapasWrap && inpChapas) {
      chapasWrap.classList.toggle('d-none', !isChapa);
      inpChapas.value = isChapa && item.qtd_chapas !== null && item.qtd_chapas !== undefined
        ? item.qtd_chapas
        : '';
    }

    document.getElementById('ajusteTitulo').textContent =
      `${item.medida ? item.medida + ' — ' : ''}${item.modelo} (${item.fornecedor})`;
    document.getElementById('ajusteUnidade').textContent = item.unidade_estoque || 'un';
    const unMinEl = document.getElementById('ajusteUnidadeMin');
    const unCompEl = document.getElementById('ajusteUnidadeCompra');
    if (unMinEl) unMinEl.textContent = item.unidade_estoque || 'un';
    if (unCompEl) unCompEl.textContent = item.unidade_compra || item.unidade_estoque || 'un';
    inpSaldo.value = isPallet ? Math.round(Number(item.saldo_atual) * 2) / 2 : item.saldo_atual;
    inpMin.value = isPallet ? Math.round(Number(item.estoque_minimo) * 2) / 2 : item.estoque_minimo;
    document.getElementById('ajusteSugestao').value = item.qtd_sugerida_compra || '';
    document.getElementById('ajusteObs').value = item.observacao || '';
    document.getElementById('ajusteMotivo').value = '';
    modalAjuste.show();
  }

  async function salvarAjuste(e) {
    e.preventDefault();
    const idEl = document.getElementById('ajusteId');
    const id = idEl.value;
    const unidade = idEl.dataset.unidade || '';
    const saldoNum = Number(document.getElementById('ajusteSaldo').value);
    const minNum = Number(document.getElementById('ajusteMinimo').value);

    if (unidade === 'pallet' && (!ehMultiploMeio(saldoNum) || !ehMultiploMeio(minNum))) {
      return StocklyUI.toast('Para pallets, informe apenas inteiros ou meio pallet (ex.: 0, 0.5, 1, 1.5).', 'warning');
    }

    const isChapa = idEl.dataset.isChapa === '1';
    const chapasRaw = String(document.getElementById('ajusteChapas')?.value ?? '').trim();
    const qtdChapas = isChapa
      ? (chapasRaw === '' ? null : Number(chapasRaw))
      : undefined;

    if (isChapa && qtdChapas !== null && (!Number.isInteger(qtdChapas) || qtdChapas < 0)) {
      return StocklyUI.toast('Informe uma quantidade de chapas inteira e maior ou igual a zero.', 'warning');
    }

    StocklyUI.setLoading('#ajusteBody', true);
    try {
      await StocklyAPI.request(`/estoque/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          saldo_atual: saldoNum,
          ...(isChapa ? { qtd_chapas: qtdChapas } : {}),
          estoque_minimo: minNum,
          qtd_sugerida_compra: document.getElementById('ajusteSugestao').value,
          observacao: document.getElementById('ajusteObs').value,
          motivo: document.getElementById('ajusteMotivo').value
        })
      });
      buscaGlobalCache.ts = 0;
      modalAjuste.hide();
      StocklyUI.toast('Saldo de estoque atualizado!', 'success');
      if (!document.getElementById('view-estoque').classList.contains('d-none')) await loadEstoque();
      else await loadDashboard();
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
    } finally {
      StocklyUI.setLoading('#ajusteBody', false);
    }
  }

  // ==================== COMPRAS & RECEBIMENTOS ====================
  function limparFiltrosCompras() {
    ['filtroCompraCategoria', 'filtroCompraFornecedor', 'filtroCompraDataDe', 'filtroCompraDataAte'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    comprasPaginaAtual = 1;
    renderCompras();
  }

  function filtrarCompras() {
    const catId = document.getElementById('filtroCompraCategoria')?.value || '';
    const fornId = document.getElementById('filtroCompraFornecedor')?.value || '';
    const dataDe = document.getElementById('filtroCompraDataDe')?.value || '';
    const dataAte = document.getElementById('filtroCompraDataAte')?.value || '';

    return comprasCache.filter(p => {
      if (catId && String(p.categoria_id) !== catId) return false;
      if (fornId && String(p.fornecedor_id) !== fornId) return false;
      const dataPed = String(p.data_pedido || '').slice(0, 10);
      if (dataDe && (!dataPed || dataPed < dataDe)) return false;
      if (dataAte && (!dataPed || dataPed > dataAte)) return false;
      return true;
    });
  }

  function gerarNumerosPaginacao(atual, total) {
    if (total <= 7) {
      return Array.from({ length: total }, (_, idx) => idx + 1);
    }
    const paginas = new Set([1, total, atual, atual - 1, atual + 1]);
    if (atual <= 3) [2, 3, 4].forEach(n => paginas.add(n));
    if (atual >= total - 2) [total - 1, total - 2, total - 3].forEach(n => paginas.add(n));

    const ordenadas = Array.from(paginas)
      .filter(n => n >= 1 && n <= total)
      .sort((a, b) => a - b);

    const resultado = [];
    for (let i = 0; i < ordenadas.length; i++) {
      if (i > 0 && ordenadas[i] - ordenadas[i - 1] > 1) {
        resultado.push('...');
      }
      resultado.push(ordenadas[i]);
    }
    return resultado;
  }

  function irParaPaginaCompras(pagina) {
    comprasPaginaAtual = pagina;
    renderCompras();
    document.getElementById('view-compras')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function renderPaginacaoCompras(totalItens, totalPaginas, inicioIdx, fimIdx) {
    const wrap = document.getElementById('paginacaoCompras');
    if (!wrap) return;

    if (!totalItens) {
      wrap.innerHTML = '';
      return;
    }

    const resumoHtml = `
      <div class="small text-secondary">
        Exibindo <strong>${inicioIdx + 1}–${fimIdx}</strong> de <strong>${totalItens}</strong> ${totalItens === 1 ? 'pedido' : 'pedidos'}
      </div>
    `;

    if (totalPaginas <= 1) {
      wrap.innerHTML = resumoHtml;
      return;
    }

    const itensPag = gerarNumerosPaginacao(comprasPaginaAtual, totalPaginas);

    wrap.innerHTML = `
      ${resumoHtml}
      <nav aria-label="Paginação de pedidos">
        <ul class="pagination pagination-sm mb-0">
          <li class="page-item ${comprasPaginaAtual === 1 ? 'disabled' : ''}">
            <button type="button" class="page-link" onclick="StocklyApp.irParaPaginaCompras(${comprasPaginaAtual - 1})" aria-label="Anterior">
              <i class="ph ph-caret-left"></i>
            </button>
          </li>
          ${itensPag.map(item => item === '...'
      ? `<li class="page-item disabled"><span class="page-link">…</span></li>`
      : `<li class="page-item ${item === comprasPaginaAtual ? 'active' : ''}">
                <button type="button" class="page-link" onclick="StocklyApp.irParaPaginaCompras(${item})">${item}</button>
              </li>`
    ).join('')}
          <li class="page-item ${comprasPaginaAtual === totalPaginas ? 'disabled' : ''}">
            <button type="button" class="page-link" onclick="StocklyApp.irParaPaginaCompras(${comprasPaginaAtual + 1})" aria-label="Próxima">
              <i class="ph ph-caret-right"></i>
            </button>
          </li>
        </ul>
      </nav>
    `;
  }

  function iniciarDragDropCompras(wrap) {
    if (comprasSortable) {
      try { comprasSortable.destroy(); } catch { }
      comprasSortable = null;
    }

    if (!wrap || typeof Sortable === 'undefined') return;
    if (wrap.querySelectorAll('.stk-compra-col[data-pedido-id]').length < 2) return;

    comprasSortable = Sortable.create(wrap, {
      animation: 180,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      draggable: '.stk-compra-col',
      filter: 'button, a, input, select',
      preventOnFilter: false,
      ghostClass: 'stk-compra-col-ghost',
      chosenClass: 'stk-compra-col-chosen',
      dragClass: 'stk-compra-col-drag',
      // No tablet/celular exige segurar ~180ms para diferenciar rolagem de arraste
      delay: 180,
      delayOnTouchOnly: true,
      touchStartThreshold: 6,
      onStart: () => {
        arrastandoCompra = true;
        wrap.classList.add('is-dragging');
      },
      onEnd: async (evt) => {
        wrap.classList.remove('is-dragging');
        setTimeout(() => { arrastandoCompra = false; }, 160);

        if (evt.oldIndex === evt.newIndex) return;

        const ids = Array.from(wrap.querySelectorAll('.stk-compra-col[data-pedido-id]'))
          .map(el => Number(el.dataset.pedidoId))
          .filter(n => n > 0);

        if (ids.length < 2) return;

        try {
          const res = await StocklyAPI.request('/compras/reordenar', {
            method: 'PUT',
            body: JSON.stringify({ ids })
          });

          if (Array.isArray(res?.ordens)) {
            const mapaOrd = new Map(res.ordens.map(o => [Number(o.id), Number(o.ordem_exibicao)]));
            comprasCache.forEach(item => {
              if (mapaOrd.has(Number(item.id))) {
                item.ordem_exibicao = mapaOrd.get(Number(item.id));
              }
            });

            // Se ainda houver algum pedido sem ordem em cache, ressincroniza silenciosamente
            if (comprasCache.some(x => x.ordem_exibicao === null || x.ordem_exibicao === undefined)) {
              comprasCache = await StocklyAPI.request('/compras');
            } else {
              comprasCache.sort((a, b) => {
                const oa = Number(a.ordem_exibicao);
                const ob = Number(b.ordem_exibicao);
                if (oa !== ob) return oa - ob;
                const da = String(a.data_pedido || '');
                const db = String(b.data_pedido || '');
                if (da !== db) return db.localeCompare(da);
                return Number(b.id) - Number(a.id);
              });
            }
          }

          StocklyUI.toast('Ordem dos pedidos salva!', 'success', 1800);
        } catch (err) {
          StocklyUI.toast(err.message || 'Não foi possível salvar a ordem.', 'error');
          await loadCompras();
        }
      }
    });
  }

  function renderCompras() {
    const wrap = document.getElementById('listaCompras');
    if (!wrap) return;

    const filtrados = filtrarCompras();
    const totalItens = filtrados.length;
    const totalPaginas = Math.max(1, Math.ceil(totalItens / COMPRAS_POR_PAGINA));

    if (comprasPaginaAtual > totalPaginas) comprasPaginaAtual = totalPaginas;
    if (comprasPaginaAtual < 1) comprasPaginaAtual = 1;

    const inicioIdx = (comprasPaginaAtual - 1) * COMPRAS_POR_PAGINA;
    const fimIdx = Math.min(inicioIdx + COMPRAS_POR_PAGINA, totalItens);
    const paginaPedidos = filtrados.slice(inicioIdx, fimIdx);
    const hoje = new Date().toISOString().slice(0, 10);

    wrap.innerHTML = paginaPedidos.length ? paginaPedidos.map(p => {
      const codigo = p.codigo_pedido || '#' + p.id;
      const itens = p.itens || [];
      const cancelado = p.status === 'CANCELADO';
      const emAberto = p.status === 'ABERTO' || p.status === 'PARCIAL';
      const atrasado = emAberto && p.previsao_entrega && p.previsao_entrega.slice(0, 10) < hoje;

      const totalPedida = itens.reduce((acc, it) => acc + Number(it.qtd_pedida || 0), 0);
      const totalRecebida = itens.reduce((acc, it) => acc + Number(it.qtd_recebida || 0), 0);
      const pctRecebido = p.status === 'CONCLUIDO'
        ? 100
        : (totalPedida > 0 ? Math.min(100, Math.round((totalRecebida / totalPedida) * 100)) : 0);

      const qtdItensLabel = `${itens.length} ${itens.length === 1 ? 'item' : 'itens'}`;
      const prevFmt = p.previsao_entrega ? fmtDataBR(p.previsao_entrega) : 'A definir';

      return `
        <div class="col-12 col-md-6 col-xl-4 stk-compra-col" data-pedido-id="${p.id}">
          <div class="stk-compra-card is-clickable d-flex flex-column ${cancelado ? 'is-canceled' : ''} ${atrasado ? 'is-atrasado' : ''}"
            role="button"
            tabindex="0"
            onclick="if (event.target.closest('.stk-compra-drag-handle')) return; StocklyApp.abrirDetalhePedido(${p.id});"
            onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();StocklyApp.abrirDetalhePedido(${p.id});}"
            title="Clique para ver detalhes ou arraste para reorganizar">

            <div class="stk-compra-header">
              <div class="d-flex align-items-center gap-1 min-w-0 flex-nowrap">
                <span class="stk-compra-drag-handle" title="Arraste para reorganizar">
                  <i class="ph-bold ph-dots-six-vertical"></i>
                </span>
                <span class="stk-compra-code flex-shrink-0">${escHtml(codigo)}</span>
              </div>
              <div class="d-flex align-items-center gap-1 flex-shrink-0 flex-nowrap">
                ${atrasado ? '<span class="badge bg-danger-subtle text-danger border border-danger-subtle fw-medium stk-compra-atraso-badge">Atrasado</span>' : ''}
                ${statusPedidoBadge(p.status)}
              </div>
            </div>

            <div class="stk-compra-body stk-compra-resumo flex-grow-1">
              <div class="d-flex justify-content-between align-items-center gap-2">
                <div class="d-flex align-items-center gap-2 min-w-0">
                  <div class="stk-compra-forn text-truncate" title="${escAttr(p.fornecedor)}">${escHtml(p.fornecedor)}</div>
                  <span class="badge bg-white text-secondary border fw-normal text-truncate stk-compra-cat-badge flex-shrink-0" title="${escAttr(p.categoria)}">${escHtml(p.categoria)}</span>
                </div>
                <span class="stk-compra-open-hint d-inline-flex align-items-center gap-1 flex-shrink-0">
                  Detalhes <i class="ph-bold ph-arrow-right"></i>
                </span>
              </div>

              <div class="stk-compra-meta-grid">
                <div><i class="ph ph-package me-1"></i><strong>${qtdItensLabel}</strong></div>
                <div class="text-end">
                  Rec. <strong>${totalRecebida.toLocaleString('pt-BR')}</strong> / ${totalPedida.toLocaleString('pt-BR')} ${escHtml(p.unidade_compra || '')}
                </div>
                <div><i class="ph ph-calendar-blank me-1"></i>Ped.: <strong>${fmtDataBR(p.data_pedido) || '-'}</strong></div>
                <div class="text-end ${atrasado ? 'text-danger fw-semibold' : ''}">
                  Prev.: <strong>${prevFmt}</strong>
                </div>
              </div>

              <div class="stk-compra-progress-track" title="Recebimento: ${pctRecebido}%">
                <div class="stk-compra-progress-fill ${cancelado ? 'is-canceled' : ''}" style="width:${pctRecebido}%"></div>
              </div>
            </div>

            <div class="stk-compra-footer mt-auto">
              ${renderStepperCompra(p)}
            </div>
          </div>
        </div>
      `;
    }).join('') : `
      <div class="col-12">
        <div class="stk-card p-4 text-center text-secondary">
          ${comprasCache.length ? 'Nenhum pedido encontrado para os filtros selecionados.' : 'Nenhum pedido de compra cadastrado ainda.'}
        </div>
      </div>
    `;

    renderPaginacaoCompras(totalItens, totalPaginas, inicioIdx, fimIdx);
    iniciarDragDropCompras(wrap);
  }

  async function loadCompras() {
    StocklyUI.setLoading('#comprasCard', true, 'Carregando pedidos...');
    try {
      comprasCache = await StocklyAPI.request('/compras');
      renderCompras();
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
    } finally {
      StocklyUI.setLoading('#comprasCard', false);
    }
  }

  function statusItemPedidoBadge(statusItem) {
    const map = {
      PENDENTE: { cls: 'bg-warning-subtle text-warning-emphasis', lbl: 'Pendente' },
      PARCIAL: { cls: 'bg-info-subtle text-info-emphasis', lbl: 'Parcial' },
      ENTREGUE: { cls: 'bg-success-subtle text-success', lbl: 'Entregue' },
      SEM_SALDO: { cls: 'bg-secondary-subtle text-secondary', lbl: 'Sem Saldo' },
      CANCELADO: { cls: 'bg-danger-subtle text-danger', lbl: 'Cancelado' }
    };
    const cfg = map[statusItem] || { cls: 'bg-light text-dark border', lbl: statusItem || '-' };
    return `<span class="badge ${cfg.cls}">${cfg.lbl}</span>`;
  }

  function abrirDetalhePedido(pedidoId) {
    if (arrastandoCompra) return;
    const p = comprasCache.find(x => x.id === pedidoId)
      || buscaGlobalCache.compras.find(x => x.id === pedidoId);
    if (!p || !modalDetalhePedido) return;

    const codigo = p.codigo_pedido || '#' + p.id;
    const itens = p.itens || [];
    const cancelado = p.status === 'CANCELADO';
    const podeCancelar = p.status === 'ABERTO' || p.status === 'PARCIAL';
    const hoje = new Date().toISOString().slice(0, 10);
    const atrasado = podeCancelar && p.previsao_entrega && p.previsao_entrega.slice(0, 10) < hoje;

    const totalPedida = itens.reduce((acc, it) => acc + Number(it.qtd_pedida || 0), 0);
    const totalRecebida = itens.reduce((acc, it) => acc + Number(it.qtd_recebida || 0), 0);
    const pct = p.status === 'CONCLUIDO'
      ? 100
      : (totalPedida > 0 ? Math.min(100, Math.round((totalRecebida / totalPedida) * 100)) : 0);

    document.getElementById('detPedCodigo').textContent = `Pedido ${codigo}`;
    document.getElementById('detPedStatus').innerHTML = statusPedidoBadge(p.status);
    document.getElementById('detPedAtraso').classList.toggle('d-none', !atrasado);
    document.getElementById('detPedSubtitulo').textContent = `${p.fornecedor} • ${p.categoria}`;

    document.getElementById('detPedStepper').innerHTML = renderStepperCompra(p);

    document.getElementById('detPedResumo').innerHTML = `
      <div class="col-6 col-md-3">
        <div class="p-2 rounded-3 border bg-white h-100">
          <div class="text-secondary" style="font-size:0.72rem;">Data do Pedido</div>
          <div class="fw-semibold small">${fmtDataBR(p.data_pedido) || '-'}</div>
        </div>
      </div>
      <div class="col-6 col-md-3">
        <div class="p-2 rounded-3 border bg-white h-100">
          <div class="text-secondary" style="font-size:0.72rem;">Previsão de Entrega</div>
          <div class="fw-semibold small ${atrasado ? 'text-danger' : ''}">
            ${fmtDataBR(p.previsao_entrega) || 'A definir'}
          </div>
        </div>
      </div>
      <div class="col-6 col-md-3">
        <div class="p-2 rounded-3 border bg-white h-100">
          <div class="text-secondary" style="font-size:0.72rem;">Último Recebimento</div>
          <div class="fw-semibold small">${fmtDataBR(p.data_entrega) || 'Aguardando'}</div>
        </div>
      </div>
      <div class="col-6 col-md-3">
        <div class="p-2 rounded-3 border bg-white h-100">
          <div class="text-secondary" style="font-size:0.72rem;">Progresso Total</div>
          <div class="fw-semibold small">
            ${totalRecebida.toLocaleString('pt-BR')} / ${totalPedida.toLocaleString('pt-BR')} ${escHtml(p.unidade_compra || '')}
            <span class="text-success">(${pct}%)</span>
          </div>
        </div>
      </div>
    `;

    const obsWrap = document.getElementById('detPedObsWrap');
    const obsEl = document.getElementById('detPedObs');
    if (p.observacao && String(p.observacao).trim()) {
      obsEl.textContent = p.observacao;
      obsWrap.classList.remove('d-none');
    } else {
      obsWrap.classList.add('d-none');
    }

    document.getElementById('detPedQtdItens').textContent =
      `${itens.length} ${itens.length === 1 ? 'item' : 'itens'}`;

    document.getElementById('detPedItens').innerHTML = itens.length ? itens.map(it => {
      const desc = `${it.medida || ''} ${it.modelo}`.trim();
      const bloqueado = cancelado || ['ENTREGUE', 'SEM_SALDO', 'CANCELADO'].includes(it.status_item);
      const pedida = Number(it.qtd_pedida || 0);
      const recebida = Number(it.qtd_recebida || 0);
      const restante = Math.max(0, pedida - recebida);

      return `
        <tr>
          <td>
            ${it.material && it.material !== 'NA'
          ? `<span class="badge bg-light text-dark border">${escHtml(it.material)}</span>`
          : '<span class="text-secondary">-</span>'}
          </td>
          <td>
            <div class="fw-semibold text-dark">
              ${it.medida ? `${escHtml(it.medida)} — ` : ''}${escHtml(it.modelo)}
            </div>
            ${it.observacao ? `<div class="text-secondary" style="font-size:0.74rem;">${escHtml(it.observacao)}</div>` : ''}
          </td>
          <td>${pedida.toLocaleString('pt-BR')} ${escHtml(p.unidade_compra || '')}</td>
          <td class="fw-semibold">${recebida.toLocaleString('pt-BR')} ${escHtml(p.unidade_compra || '')}</td>
          <td class="${restante > 0 && !bloqueado ? 'fw-semibold text-warning-emphasis' : 'text-secondary'}">
            ${restante.toLocaleString('pt-BR')} ${escHtml(p.unidade_compra || '')}
          </td>
          <td>${statusItemPedidoBadge(it.status_item)}</td>
          <td class="text-end text-nowrap">
            ${!bloqueado ? `
              <button type="button" class="btn btn-sm btn-outline-success py-0 px-2 d-inline-flex align-items-center gap-1"
                onclick="StocklyApp.abrirRecebimentoDoDetalhePedido(${it.id}, '${escAttr(desc)}', '${escAttr(p.unidade_compra)}', '${escAttr(p.unidade_estoque)}', ${pedida}, ${recebida})">
                <i class="ph ph-package"></i> Dar Entrada
              </button>
            ` : '<span class="text-secondary">—</span>'}
          </td>
        </tr>
      `;
    }).join('') : `<tr><td colspan="7" class="text-center text-secondary py-3">Nenhum item neste pedido.</td></tr>`;

    document.getElementById('detPedAcoesEsquerda').innerHTML = `
      ${!cancelado ? `
        <button type="button" class="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1"
          onclick="StocklyApp.editarDoDetalhePedido(${p.id})">
          <i class="ph ph-pencil-simple"></i> Editar Pedido
        </button>
        <button type="button" class="btn btn-outline-primary btn-sm d-inline-flex align-items-center gap-1"
          onclick="StocklyApp.enviarDoDetalhePedido(${p.id})">
          <i class="ph ph-paper-plane-tilt"></i> Enviar ao Fornecedor
        </button>
      ` : ''}
      ${podeCancelar ? `
        <button type="button" class="btn btn-outline-warning btn-sm d-inline-flex align-items-center gap-1"
          onclick="StocklyApp.cancelarDoDetalhePedido(${p.id}, '${escAttr(codigo)}')">
          <i class="ph ph-prohibit"></i> Cancelar Pedido
        </button>
      ` : ''}
      <button type="button" class="btn btn-outline-danger btn-sm d-inline-flex align-items-center gap-1"
        onclick="StocklyApp.excluirDoDetalhePedido(${p.id}, '${escAttr(codigo)}')">
        <i class="ph ph-trash"></i> Excluir
      </button>
    `;

    modalDetalhePedido.show();
  }

  function abrirRecebimentoDoDetalhePedido(itemId, desc, unCompra, unEstoque, pedida, recebida) {
    modalDetalhePedido?.hide();
    abrirRecebimento(itemId, desc, unCompra, unEstoque, pedida, recebida);
  }

  function enviarDoDetalhePedido(pedidoId) {
    modalDetalhePedido?.hide();
    abrirModalEnvioPorId(pedidoId);
  }

  function editarDoDetalhePedido(pedidoId) {
    modalDetalhePedido?.hide();
    abrirEditarPedido(pedidoId);
  }

  function abrirEditarPedido(pedidoId) {
    const p = comprasCache.find(x => x.id === pedidoId);
    if (!p || !modalNovoPed) return;
    if (p.status === 'CANCELADO') {
      return StocklyUI.toast('Não é possível editar um pedido cancelado.', 'warning');
    }

    const codigo = p.codigo_pedido || '#' + p.id;
    const itens = p.itens || [];
    const temRecebimento = itens.some(it => Number(it.qtd_recebida || 0) > 0);

    document.getElementById('pedId').value = String(p.id);
    document.getElementById('novoPedidoTitulo').textContent = `Editar Pedido ${codigo}`;
    document.getElementById('btnSalvarPedido').textContent = 'Salvar Alterações';

    const selCat = document.getElementById('pedCategoria');
    selCat.value = String(p.categoria_id || '');
    selCat.disabled = temRecebimento;

    document.getElementById('pedFornecedor').value = String(p.fornecedor_id || '');
    document.getElementById('pedData').value = String(p.data_pedido || '').slice(0, 10);
    document.getElementById('pedPrevisao').value = p.previsao_entrega ? String(p.previsao_entrega).slice(0, 10) : '';
    document.getElementById('pedObservacao').value = p.observacao || '';

    const wrap = document.getElementById('linhasPedido');
    wrap.innerHTML = '';
    if (itens.length) {
      itens.forEach(it => addLinhaPedido(it));
    } else {
      addLinhaPedido();
    }

    modalNovoPed.show();
  }

  function cancelarDoDetalhePedido(id, codigo) {
    modalDetalhePedido?.hide();
    cancelarPedido(id, codigo);
  }

  function excluirDoDetalhePedido(id, codigo) {
    modalDetalhePedido?.hide();
    excluirPedido(id, codigo);
  }

  async function cancelarPedido(id, codigo) {
    const { confirmed, value } = await StocklyUI.confirm({
      title: `Cancelar pedido ${codigo}?`,
      message: 'Os itens pendentes não poderão mais receber entrada no estoque.',
      variant: 'warning',
      confirmText: 'Confirmar Cancelamento',
      showInput: true,
      inputLabel: 'Motivo do cancelamento (opcional)',
      inputPlaceholder: 'Ex: Fornecedor sem saldo ou pedido substituído'
    });
    if (!confirmed) return;

    StocklyUI.setLoading('#comprasCard', true, 'Cancelando pedido...');
    try {
      const res = await StocklyAPI.request(`/compras/${id}/cancelar`, {
        method: 'PATCH',
        body: JSON.stringify({ motivo: value })
      });
      StocklyUI.toast(res.message || 'Pedido cancelado!', 'warning');
      await loadCompras();
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
      StocklyUI.setLoading('#comprasCard', false);
    }
  }

  async function excluirPedido(id, codigo) {
    const { confirmed } = await StocklyUI.confirm({
      title: `Excluir pedido ${codigo}?`,
      message: 'O registro da compra e seus itens serão removidos permanentemente. Esta ação não pode ser desfeita.',
      variant: 'danger',
      confirmText: 'Excluir Permanentemente'
    });
    if (!confirmed) return;

    StocklyUI.setLoading('#comprasCard', true, 'Excluindo registro...');
    try {
      const res = await StocklyAPI.request(`/compras/${id}`, { method: 'DELETE' });
      StocklyUI.toast(res.message || 'Registro de compra excluído!', 'info');
      await loadCompras();
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
      StocklyUI.setLoading('#comprasCard', false);
    }
  }

  function addLinhaPedido(itemExistente = null) {
    const catId = Number(document.getElementById('pedCategoria').value);
    const catObj = meta.categorias.find(c => c.id === catId);
    const insumosCat = catId ? meta.insumos.filter(i => i.categoria_id === catId) : [];
    const placeholderQtd = catObj ? `Quantidade (${catObj.unidade_compra})` : 'Informe a quantidade';

    const qtdRecebida = Number(itemExistente?.qtd_recebida || 0);
    const travarItem = qtdRecebida > 0;
    const minQtd = travarItem ? qtdRecebida : 0.01;

    const firstOption = catId
      ? `<option value="">Selecione o item</option>`
      : `<option value="">Selecione a categoria primeiro</option>`;

    const row = document.createElement('div');
    row.className = 'row g-2 align-items-center linha-pedido';
    if (itemExistente?.id) row.dataset.itemId = String(itemExistente.id);
    row.dataset.qtdRecebida = String(qtdRecebida);

    row.innerHTML = `
      <div class="col-7">
        <select class="form-select form-select-sm sel-insumo" required ${(!catId || travarItem) ? 'disabled' : ''}>
          ${firstOption}
          ${insumosCat.map(i => `<option value="${i.id}">${i.medida ? i.medida + ' — ' : ''}${i.modelo}${i.material !== 'NA' ? ' (' + i.material + ')' : ''}</option>`).join('')}
        </select>
      </div>
      <div class="col-4">
        <input type="number" step="0.01" min="${minQtd}" class="form-control form-control-sm inp-qtd"
          placeholder="${escAttr(placeholderQtd)}"
          value="${itemExistente ? Number(itemExistente.qtd_pedida || '') : ''}"
          title="${travarItem ? `Já recebido: ${qtdRecebida}` : ''}"
          required>
      </div>
      <div class="col-1 text-end">
        <button type="button" class="btn btn-sm btn-link p-0 ${travarItem ? 'text-secondary opacity-50' : 'text-danger'}"
          ${travarItem ? 'disabled title="Item já possui recebimento registrado"' : 'onclick="this.closest(\'.linha-pedido\').remove()" title="Remover item"'}>
          <i class="ph ph-trash"></i>
        </button>
      </div>
    `;
    document.getElementById('linhasPedido').appendChild(row);

    if (itemExistente?.insumo_id) {
      row.querySelector('.sel-insumo').value = String(itemExistente.insumo_id);
    }
  }

  async function salvarNovoPedido(e) {
    e.preventDefault();
    const pedId = Number(document.getElementById('pedId')?.value || 0);
    const categoriaId = Number(document.getElementById('pedCategoria').value);
    const fornecedorId = Number(document.getElementById('pedFornecedor').value);
    const observacao = document.getElementById('pedObservacao')?.value.trim() || null;

    if (!categoriaId) {
      return StocklyUI.toast('Selecione a categoria do pedido.', 'warning');
    }
    if (!fornecedorId) {
      return StocklyUI.toast('Selecione o fornecedor do pedido.', 'warning');
    }

    const linhas = Array.from(document.querySelectorAll('#linhasPedido .linha-pedido')).map(r => ({
      id: r.dataset.itemId ? Number(r.dataset.itemId) : undefined,
      insumo_id: Number(r.querySelector('.sel-insumo').value),
      qtd_pedida: Number(r.querySelector('.inp-qtd').value)
    }));

    if (!linhas.length) {
      return StocklyUI.toast('Adicione ao menos 1 item no pedido.', 'warning');
    }
    if (linhas.some(l => !l.insumo_id || !Number.isFinite(l.qtd_pedida) || l.qtd_pedida <= 0)) {
      return StocklyUI.toast('Selecione o item e informe uma quantidade válida em todas as linhas.', 'warning');
    }

    const dataPedido = document.getElementById('pedData').value;
    const previsaoEntrega = document.getElementById('pedPrevisao').value || null;

    StocklyUI.setLoading('#novoPedidoBody', true, pedId ? 'Salvando alterações...' : 'Salvando pedido...');
    try {
      if (pedId) {
        const resEdit = await StocklyAPI.request(`/compras/${pedId}`, {
          method: 'PUT',
          body: JSON.stringify({
            categoria_id: categoriaId,
            fornecedor_id: fornecedorId,
            data_pedido: dataPedido,
            previsao_entrega: previsaoEntrega,
            observacao,
            itens: linhas
          })
        });
        modalNovoPed.hide();
        StocklyUI.toast(resEdit.message || 'Pedido atualizado com sucesso!', 'success');
        if (!document.getElementById('view-compras').classList.contains('d-none')) await loadCompras();
        else await loadDashboard();
        return;
      }

      const criado = await StocklyAPI.request('/compras', {
        method: 'POST',
        body: JSON.stringify({
          categoria_id: categoriaId,
          fornecedor_id: fornecedorId,
          data_pedido: dataPedido,
          previsao_entrega: previsaoEntrega,
          observacao,
          itens: linhas
        })
      });

      const fornObj = meta.fornecedores.find(f => f.id === fornecedorId);
      const catObj = meta.categorias.find(c => c.id === categoriaId);
      const pedidoResumo = {
        id: criado.id,
        codigo_pedido: criado.codigo_pedido || `#${criado.id}`,
        fornecedor_id: fornecedorId,
        fornecedor: fornObj?.nome || 'Fornecedor',
        categoria: catObj?.nome || '',
        unidade_compra: catObj?.unidade_compra || 'un.',
        data_pedido: dataPedido,
        previsao_entrega: previsaoEntrega,
        itens: linhas.map(l => {
          const ins = meta.insumos.find(i => i.id === l.insumo_id);
          return {
            medida: ins?.medida || '',
            modelo: ins?.modelo || 'Item',
            material: ins?.material || 'NA',
            qtd_pedida: l.qtd_pedida
          };
        })
      };

      modalNovoPed.hide();
      StocklyUI.toast(`Pedido ${pedidoResumo.codigo_pedido} criado com sucesso!`, 'success');

      if (!document.getElementById('view-compras').classList.contains('d-none')) await loadCompras();
      else await loadDashboard();

      const { confirmed } = await StocklyUI.confirm({
        title: `Enviar pedido ${pedidoResumo.codigo_pedido}?`,
        message: `Deseja enviar a mensagem do pedido para ${pedidoResumo.fornecedor} por WhatsApp ou E-mail agora?`,
        variant: 'success',
        confirmText: 'Sim, enviar mensagem',
        cancelText: 'Agora não'
      });

      if (confirmed) {
        abrirModalEnvioPedido(pedidoResumo);
      }
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
    } finally {
      StocklyUI.setLoading('#novoPedidoBody', false);
    }
  }

  // ==================== RELATÓRIO DINÂMICO DE COMPRAS ====================
  const REL_COMPRAS_COLUNAS = [
    { key: 'codigo', label: 'Pedido', checked: true },
    { key: 'status', label: 'Status Pedido', checked: true },
    { key: 'fornecedor', label: 'Fornecedor', checked: true },
    { key: 'categoria', label: 'Matéria-prima', checked: true },
    { key: 'data_pedido', label: 'Data Pedido', checked: true },
    { key: 'previsao', label: 'Prev. Entrega', checked: true },
    { key: 'data_entrega', label: 'Últ. Entrega', checked: false },
    { key: 'material', label: 'Material', checked: true },
    { key: 'item', label: 'Medida / Item', checked: true },
    { key: 'qtd_pedida', label: 'Qtd. Pedida', checked: true },
    { key: 'qtd_recebida', label: 'Qtd. Recebida', checked: true },
    { key: 'qtd_pendente', label: 'Falta Receber', checked: true },
    { key: 'status_item', label: 'Status Item', checked: true },
    { key: 'notas_fiscais', label: 'Notas Fiscais', checked: true },
    { key: 'observacao', label: 'Observação', checked: false }
  ];

  function abrirModalRelatorioCompras() {
    if (!modalRelatorioCompras) return;

    // Pré-seleciona os pedidos visíveis pelos filtros atuais da tela Compras
    const filtradosTela = filtrarCompras();
    relatorioPedidosSel.clear();
    filtradosTela.forEach(p => relatorioPedidosSel.add(p.id));

    document.getElementById('relPedBusca').value = '';
    document.getElementById('relPedStatus').value = '';

    const colWrap = document.getElementById('relColunasWrap');
    if (colWrap && !colWrap.children.length) {
      colWrap.innerHTML = REL_COMPRAS_COLUNAS.map(c => `
        <label class="form-check form-check-inline small mb-0 bg-white border rounded-pill px-2 py-1">
          <input class="form-check-input ms-0 me-1 rel-col-check" type="checkbox" value="${c.key}" ${c.checked ? 'checked' : ''}>
          <span>${escHtml(c.label)}</span>
        </label>
      `).join('');
    }

    renderListaRelatorioCompras();
    modalRelatorioCompras.show();
  }

  function obterPedidosFiltradosModalRelatorio() {
    const termo = (document.getElementById('relPedBusca')?.value || '').trim().toLowerCase();
    const status = document.getElementById('relPedStatus')?.value || '';

    return comprasCache.filter(p => {
      if (status && p.status !== status) return false;
      if (termo) {
        const itensTxt = (p.itens || []).map(i => `${i.medida || ''} ${i.modelo}`).join(' ');
        const texto = `${p.codigo_pedido || '#' + p.id} ${p.fornecedor} ${p.categoria} ${itensTxt}`.toLowerCase();
        if (!texto.includes(termo)) return false;
      }
      return true;
    });
  }

  function atualizarContadorRelatorioCompras() {
    const el = document.getElementById('relPedContador');
    if (!el) return;
    const qtd = relatorioPedidosSel.size;
    el.textContent = `${qtd} ${qtd === 1 ? 'selecionado' : 'selecionados'}`;
  }

  function renderListaRelatorioCompras() {
    const wrap = document.getElementById('relPedLista');
    const infoEl = document.getElementById('relPedInfoFiltro');
    if (!wrap) return;

    const lista = obterPedidosFiltradosModalRelatorio();
    if (infoEl) {
      infoEl.textContent = `Exibindo ${lista.length} de ${comprasCache.length} pedido(s)`;
    }

    wrap.innerHTML = lista.length ? lista.map(p => {
      const checked = relatorioPedidosSel.has(p.id);
      const codigo = p.codigo_pedido || '#' + p.id;
      const itens = p.itens || [];
      return `
        <label class="stk-rel-ped-item ${checked ? 'is-selected' : ''}">
          <input type="checkbox" class="form-check-input mt-0 flex-shrink-0"
            ${checked ? 'checked' : ''}
            onchange="StocklyApp.alternarSelecaoPedidoRelatorio(${p.id}, this.checked)">
          <div class="min-w-0 flex-grow-1">
            <div class="d-flex flex-wrap align-items-center justify-content-between gap-1">
              <div class="small fw-semibold text-dark text-truncate">
                ${escHtml(codigo)} — ${escHtml(p.fornecedor)}
              </div>
              ${statusPedidoBadge(p.status)}
            </div>
            <div class="text-secondary" style="font-size:0.74rem;">
              ${escHtml(p.categoria)} • ${itens.length} ${itens.length === 1 ? 'item' : 'itens'} • Pedido em ${fmtDataBR(p.data_pedido) || '-'}
            </div>
          </div>
        </label>
      `;
    }).join('') : `<div class="p-4 text-center text-secondary small">Nenhum pedido encontrado.</div>`;

    atualizarContadorRelatorioCompras();
  }

  function alternarSelecaoPedidoRelatorio(pedidoId, marcado) {
    if (marcado) relatorioPedidosSel.add(pedidoId);
    else relatorioPedidosSel.delete(pedidoId);
    renderListaRelatorioCompras();
  }

  function marcarTodosRelatorioCompras(marcar) {
    const visiveis = obterPedidosFiltradosModalRelatorio();
    visiveis.forEach(p => {
      if (marcar) relatorioPedidosSel.add(p.id);
      else relatorioPedidosSel.delete(p.id);
    });
    renderListaRelatorioCompras();
  }

  async function gerarRelatorioCompras(formato) {
    const pedidoIds = Array.from(relatorioPedidosSel);
    if (!pedidoIds.length) {
      return StocklyUI.toast('Marque pelo menos 1 pedido para gerar o relatório.', 'warning');
    }

    const colunas = Array.from(document.querySelectorAll('#relColunasWrap .rel-col-check:checked'))
      .map(el => el.value);
    if (!colunas.length) {
      return StocklyUI.toast('Selecione pelo menos 1 coluna para o relatório.', 'warning');
    }

    const incluirRecebimentos = Boolean(document.getElementById('relIncluirRecebimentos')?.checked);

    StocklyUI.setLoading('#relComprasBody', true, `Gerando ${formato.toUpperCase()}...`);
    try {
      const token = StocklyAPI.getToken();
      const res = await fetch(`${window.STOCKLY_CONFIG.API_BASE_URL}/compras/relatorio`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          formato,
          pedido_ids: pedidoIds,
          colunas,
          incluir_recebimentos: incluirRecebimentos
        })
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Falha ao gerar relatório de compras.');
      }

      const blob = await res.blob();
      const ext = formato === 'excel' ? 'xlsx' : 'pdf';
      const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `stockly-compras-${stamp}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      StocklyUI.toast(`Relatório ${formato.toUpperCase()} gerado com ${pedidoIds.length} pedido(s)!`, 'success');
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
    } finally {
      StocklyUI.setLoading('#relComprasBody', false);
    }
  }

  // ==================== ENVIO DE MENSAGEM DO PEDIDO (WHATSAPP / E-MAIL) ====================
  function alternarCanaisEnvio() {
    const zap = document.getElementById('envioCanalZap')?.checked;
    const email = document.getElementById('envioCanalEmail')?.checked;
    document.getElementById('envioBlocoZap')?.classList.toggle('d-none', !zap);
    document.getElementById('envioBlocoEmail')?.classList.toggle('d-none', !email);
    document.getElementById('envioBlocoAssunto')?.classList.toggle('d-none', !email);
  }

  function execEditorCmd(cmd) {
    const editor = document.getElementById('envioEditor');
    if (!editor) return;
    editor.focus();
    document.execCommand(cmd, false, null);
  }

  function lerArquivosImagem(files) {
    Array.from(files || []).forEach(file => {
      if (!file.type.startsWith('image/')) return;
      if (envioImagens.length >= 6) {
        return StocklyUI.toast('Limite de 6 imagens por envio.', 'warning');
      }
      const reader = new FileReader();
      reader.onload = () => {
        envioImagens.push({
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          nome: file.name || `imagem-${envioImagens.length + 1}.png`,
          tipo: file.type,
          dataUrl: reader.result
        });
        renderPreviewImagensEnvio();
      };
      reader.readAsDataURL(file);
    });
  }

  function onSelecionarImagensEnvio(e) {
    lerArquivosImagem(e.target.files);
    e.target.value = '';
  }

  function onColarImagemEditor(e) {
    const items = e.clipboardData?.items || [];
    const imgs = [];
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) imgs.push(file);
      }
    }
    if (imgs.length) {
      e.preventDefault();
      lerArquivosImagem(imgs);
    }
  }

  function removerImagemEnvio(imgId) {
    envioImagens = envioImagens.filter(i => i.id !== imgId);
    renderPreviewImagensEnvio();
  }

  async function copiarImagemEnvio(imgId) {
    const img = envioImagens.find(i => i.id === imgId);
    if (!img) return;
    try {
      const blob = await (await fetch(img.dataUrl)).blob();
      await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
      StocklyUI.toast('Imagem copiada! Pressione Ctrl+V na conversa do WhatsApp.', 'info');
    } catch {
      StocklyUI.toast('Não foi possível copiar automaticamente. Salve ou arraste a imagem no WhatsApp.', 'warning');
    }
  }

  function renderPreviewImagensEnvio() {
    const wrap = document.getElementById('envioPreviewImgs');
    if (!wrap) return;
    wrap.innerHTML = envioImagens.map(img => `
      <div class="stk-img-thumb" title="${escAttr(img.nome)}">
        <img src="${img.dataUrl}" alt="${escAttr(img.nome)}">
        <div class="stk-img-thumb-actions">
          <button type="button" title="Copiar imagem para colar no WhatsApp" onclick="StocklyApp.copiarImagemEnvio('${img.id}')">
            <i class="ph ph-copy"></i>
          </button>
          <button type="button" title="Remover imagem" onclick="StocklyApp.removerImagemEnvio('${img.id}')">
            <i class="ph ph-x"></i>
          </button>
        </div>
      </div>
    `).join('');
  }

  // Converte HTML do editor para sintaxe do WhatsApp (*negrito*, _itálico_, sublinhado Unicode, • marcadores)
  function htmlParaWhatsApp(html) {
    const box = document.createElement('div');
    box.innerHTML = html;

    const aplicarSublinhadoUnicode = (txt) =>
      txt.replace(/[^\s]/g, ch => `${ch}\u0332`);

    const wrapToken = (txt, token) => {
      const m = txt.match(/^(\s*)([\s\S]*?)(\s*)$/);
      if (!m || !m[2]) return txt;
      return `${m[1]}${token}${m[2]}${token}${m[3]}`;
    };

    const walk = (node) => {
      if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || '';
      if (node.nodeType !== Node.ELEMENT_NODE) return '';

      const tag = node.tagName.toUpperCase();
      const inner = Array.from(node.childNodes).map(walk).join('');

      if (tag === 'BR') return '\n';
      if (tag === 'B' || tag === 'STRONG') return wrapToken(inner, '*');
      if (tag === 'I' || tag === 'EM') return wrapToken(inner, '_');
      if (tag === 'U') return aplicarSublinhadoUnicode(inner);
      if (tag === 'LI') return `• ${inner.trim()}\n`;
      if (tag === 'UL' || tag === 'OL') return `\n${inner}`;
      if (tag === 'P' || tag === 'DIV') return `${inner}\n`;
      return inner;
    };

    return walk(box).replace(/\n{3,}/g, '\n\n').trim();
  }

  function abrirModalEnvioPorId(pedidoId) {
    const p = comprasCache.find(x => x.id === pedidoId);
    if (!p) return;
    abrirModalEnvioPedido(p);
  }

  function abrirModalEnvioPedido(p) {
    if (!modalEnviarPed) return;
    const forn = meta.fornecedores.find(f => f.id === p.fornecedor_id || f.nome === p.fornecedor);
    const contato = String(forn?.contato || '');
    const emailMatch = contato.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    const foneMatch = contato.match(/(\+?\d[\d\s().-]{8,}\d)/);

    const temEmail = Boolean(emailMatch);
    const temFone = Boolean(foneMatch);

    document.getElementById('envioPedidoId').value = p.id;
    document.getElementById('envioPedidoSubtitulo').textContent =
      `${p.codigo_pedido || '#' + p.id} • ${p.fornecedor} (${p.categoria || 'Pedido'})`;

    document.getElementById('envioTelefone').value = foneMatch ? foneMatch[0].trim() : '';
    document.getElementById('envioEmail').value = emailMatch ? emailMatch[0].trim() : '';
    document.getElementById('envioAssunto').value =
      `Pedido de Compra ${p.codigo_pedido || '#' + p.id} — ${p.categoria || 'Insumos'}`;

    document.getElementById('envioCanalZap').checked = temFone || !temEmail;
    document.getElementById('envioCanalEmail').checked = temEmail;
    alternarCanaisEnvio();

    const listaItensHtml = (p.itens || []).map(it => {
      const qual = it.material && it.material !== 'NA' ? ` (${escHtml(it.material)})` : '';
      const medida = it.medida ? `${escHtml(it.medida)} — ` : '';
      return `<li><b>${medida}${escHtml(it.modelo)}${qual}</b>: ${Number(it.qtd_pedida).toLocaleString('pt-BR')} ${escHtml(p.unidade_compra || '')}</li>`;
    }).join('');

    const prevTxt = p.previsao_entrega ? `<br><u>Previsão de entrega:</u> ${fmtDataBR(p.previsao_entrega)}` : '';

    document.getElementById('envioEditor').innerHTML = `
      <div>Olá, <b>${escHtml(p.fornecedor)}</b>!</div>
      <div>Segue nosso pedido de compra <b>${escHtml(p.codigo_pedido || '#' + p.id)}</b> (${fmtDataBR(p.data_pedido)}):</div>
      <ul>${listaItensHtml}</ul>
      <div><i>Favor confirmar o recebimento e prazo de entrega.</i>${prevTxt}</div>
    `;

    envioImagens = [];
    renderPreviewImagensEnvio();
    modalEnviarPed.show();
  }

  async function enviarMensagemPedido(e) {
    e.preventDefault();
    const pedidoId = document.getElementById('envioPedidoId').value;
    const enviarWhatsapp = document.getElementById('envioCanalZap').checked;
    const enviarEmail = document.getElementById('envioCanalEmail').checked;
    const telefone = document.getElementById('envioTelefone').value.trim();
    const email = document.getElementById('envioEmail').value.trim();
    const assunto = document.getElementById('envioAssunto').value.trim();
    const editor = document.getElementById('envioEditor');
    const mensagemHtml = editor.innerHTML.trim();
    const mensagemWhatsapp = htmlParaWhatsApp(mensagemHtml);

    if (!enviarWhatsapp && !enviarEmail) {
      return StocklyUI.toast('Ative WhatsApp ou E-mail para enviar.', 'warning');
    }
    if (!mensagemWhatsapp) {
      return StocklyUI.toast('Escreva a mensagem antes de enviar.', 'warning');
    }
    if (enviarWhatsapp && telefone.replace(/\D/g, '').length < 10) {
      return StocklyUI.toast('Informe o número de WhatsApp com DDD.', 'warning');
    }
    if (enviarEmail && !email.includes('@')) {
      return StocklyUI.toast('Informe um e-mail válido.', 'warning');
    }

    StocklyUI.setLoading('#envioPedidoBody', true, 'Enviando mensagem...');
    try {
      const resp = await StocklyAPI.request(`/compras/${pedidoId}/notificar`, {
        method: 'POST',
        body: JSON.stringify({
          enviar_email: enviarEmail,
          enviar_whatsapp: enviarWhatsapp,
          email,
          assunto,
          telefone,
          mensagem_html: mensagemHtml,
          mensagem_whatsapp: mensagemWhatsapp,
          imagens: envioImagens
        })
      });

      if (resp.resultado?.email?.enviado) {
        StocklyUI.toast(`E-mail enviado para ${resp.resultado.email.destino}!`, 'success');
      }

      if (resp.resultado?.whatsapp?.modo === 'api') {
        StocklyUI.toast('Mensagem enviada no WhatsApp com sucesso!', 'success');
        modalEnviarPed.hide();
      } else if (resp.resultado?.whatsapp?.url) {
        window.open(resp.resultado.whatsapp.url, '_blank', 'noopener');
        if (envioImagens.length) {
          StocklyUI.toast(
            'WhatsApp aberto! Clique no ícone de copiar nas miniaturas para colar as imagens na conversa.',
            'info',
            6000
          );
        } else {
          StocklyUI.toast('WhatsApp aberto com a mensagem formatada!', 'success');
          modalEnviarPed.hide();
        }
      } else {
        modalEnviarPed.hide();
      }
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
    } finally {
      StocklyUI.setLoading('#envioPedidoBody', false);
    }
  }

  function abrirRecebimento(itemId, desc, unCompra, unEstoque, pedida, recebida) {
    const recItemEl = document.getElementById('recItemId');
    recItemEl.value = itemId;
    recItemEl.dataset.unEstoque = unEstoque || '';

    const inpEntrada = document.getElementById('recEntradaManual');
    inpEntrada.step = unEstoque === 'pallet' ? '0.5' : '0.01';
    inpEntrada.min = '0';
    inpEntrada.value = '';

    document.getElementById('recResumo').textContent =
      `${desc} — Pedido: ${pedida} | Recebido até agora: ${recebida}`;
    document.getElementById('recUnCompra').textContent = unCompra;
    document.getElementById('recUnEstoque').textContent = unEstoque;
    document.getElementById('recData').value = new Date().toISOString().slice(0, 10);
    document.getElementById('recQtdEntregue').value = Math.max(0, pedida - recebida);
    document.getElementById('recNF').value = '';
    document.getElementById('recObs').value = '';
    document.getElementById('recSemSaldo').checked = false;
    modalRec.show();
  }

  async function salvarRecebimento(e) {
    e.preventDefault();
    const recItemEl = document.getElementById('recItemId');
    const itemId = recItemEl.value;
    const unEstoque = recItemEl.dataset.unEstoque || '';
    const entradaRaw = document.getElementById('recEntradaManual').value;

    if (entradaRaw !== '' && unEstoque === 'pallet' && !ehMultiploMeio(Number(entradaRaw))) {
      return StocklyUI.toast('A entrada manual de pallets deve ser múltipla de 0,5 (ex.: 0.5, 1, 1.5).', 'warning');
    }

    StocklyUI.setLoading('#recBody', true);
    try {
      await StocklyAPI.request(`/compras/itens/${itemId}/recebimentos`, {
        method: 'POST',
        body: JSON.stringify({
          data_recebimento: document.getElementById('recData').value,
          qtd_entregue: document.getElementById('recQtdEntregue').value,
          qtd_entrada_estoque: entradaRaw,
          nota_fiscal: document.getElementById('recNF').value,
          observacao: document.getElementById('recObs').value.trim(),
          sem_saldo: document.getElementById('recSemSaldo').checked
        })
      });
      modalRec.hide();
      StocklyUI.toast('Recebimento registrado e saldo atualizado!', 'success');
      if (!document.getElementById('view-inicio').classList.contains('d-none')) loadDashboard();
      else loadCompras();
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
    } finally {
      StocklyUI.setLoading('#recBody', false);
    }
  }

  // ==================== SUPRIMENTOS (FORNECEDORES, INSUMOS E AUDITORIA) ====================
  async function loadSuprimentos() {
    StocklyUI.setLoading('#fornecedoresCard', true, 'Carregando cadastros...');
    try {
      await loadMeta();
      document.getElementById('cntFornecedores').textContent = meta.fornecedores.length;
      document.getElementById('cntInsumos').textContent = meta.insumos.length;

      const supCat = document.getElementById('filtroSupCategoria');
      const prevSupCat = supCat.value;
      supCat.innerHTML = `<option value="">Todas categorias</option>` +
        meta.categorias.map(c => `<option value="${c.id}">${c.nome}</option>`).join('');
      supCat.value = prevSupCat;

      document.getElementById('fornCategoria').innerHTML =
        `<option value="">Selecione a categoria principal (opcional)</option>` +
        meta.categorias.map(c => `<option value="${c.id}">${c.nome}</option>`).join('');

      document.getElementById('insumoCategoria').innerHTML =
        `<option value="">Selecione a categoria</option>` +
        meta.categorias.map(c => `<option value="${c.id}">${c.nome}</option>`).join('');

      document.getElementById('insumoFornEstoque').innerHTML =
        `<option value="">Selecione o fornecedor</option>` +
        meta.fornecedores.map(f => `<option value="${f.id}">${escHtml(f.nome)}${f.categoria_principal ? ` (${escHtml(f.categoria_principal)})` : ''}</option>`).join('');

      renderFornecedores();
      renderInsumos();
    } finally {
      StocklyUI.setLoading('#fornecedoresCard', false);
    }
  }

  function renderFornecedores() {
    const tb = document.getElementById('tbFornecedores');
    tb.innerHTML = meta.fornecedores.map(f => `
      <tr class="stk-row-clickable" onclick="StocklyApp.abrirModalFornecedor(${f.id})" title="Clique para editar o fornecedor">
        <td class="fw-semibold">${f.nome}</td>
        <td>${f.categoria_principal || '<span class="text-secondary">-</span>'}</td>
        <td>${f.contato || '<span class="text-secondary">-</span>'}</td>
        <td>${f.prazo_medio_dias ? f.prazo_medio_dias + ' dias' : '<span class="text-secondary">-</span>'}</td>
        <td class="text-secondary">${f.observacao || '-'}</td>
        <td class="text-end text-nowrap">
          <button type="button" class="btn btn-sm btn-light border me-1"
            onclick="event.stopPropagation(); StocklyApp.abrirModalFornecedor(${f.id})">
            <i class="ph ph-pencil-simple"></i>
          </button>
          <button type="button" class="btn btn-sm btn-light border text-danger"
            onclick="event.stopPropagation(); StocklyApp.desativarFornecedor(${f.id}, '${escAttr(f.nome)}')">
            <i class="ph ph-trash"></i>
          </button>
        </td>
      </tr>
    `).join('') || `<tr><td colspan="6" class="text-center text-secondary py-4">Nenhum fornecedor cadastrado.</td></tr>`;
  }

  function renderInsumos() {
    const cat = document.getElementById('filtroSupCategoria').value;
    const busca = document.getElementById('filtroSupBusca').value.trim().toLowerCase();
    const filtrados = meta.insumos.filter(i => {
      if (cat && String(i.categoria_id) !== cat) return false;
      if (busca) {
        const txt = `${i.modelo} ${i.medida || ''} ${i.chapa_modelos || ''} ${i.categoria} ${i.fornecedores || ''}`.toLowerCase();
        if (!txt.includes(busca)) return false;
      }
      return true;
    });

    document.getElementById('tbInsumos').innerHTML = filtrados.map(i => `
      <tr class="stk-row-clickable" onclick="StocklyApp.abrirModalInsumo(${i.id})" title="Clique para editar o insumo">
        <td>${i.categoria}</td>
        <td>${i.material !== 'NA' ? `<span class="badge bg-light text-dark border">${i.material}</span>` : '-'}</td>
        <td class="fw-semibold">${i.medida || '-'}</td>
        <td>${i.modelo}</td>
        <td>
          ${i.fornecedores
        ? `<div class="d-flex flex-wrap gap-1">${String(i.fornecedores).split(',').map(f => `<span class="badge bg-light text-dark border fw-normal">${escHtml(f.trim())}</span>`).join('')}</div>`
        : '<span class="text-secondary">-</span>'}
        </td>
        <td class="text-secondary">${i.chapa_modelos || '-'}</td>
        <td class="text-secondary">${i.unidade_estoque} / ${i.unidade_compra}</td>
        <td class="text-end text-nowrap">
          <button type="button" class="btn btn-sm btn-light border me-1"
            onclick="event.stopPropagation(); StocklyApp.abrirModalInsumo(${i.id})">
            <i class="ph ph-pencil-simple"></i>
          </button>
          <button type="button" class="btn btn-sm btn-light border text-danger"
            onclick="event.stopPropagation(); StocklyApp.desativarInsumo(${i.id}, '${escAttr(i.modelo)}')">
            <i class="ph ph-trash"></i>
          </button>
        </td>
      </tr>
    `).join('') || `<tr><td colspan="8" class="text-center text-secondary py-4">Nenhum insumo encontrado.</td></tr>`;
  }

  function abrirModalFornecedor(id = null) {
    const f = id ? meta.fornecedores.find(x => x.id === id) : null;
    document.getElementById('fornModalTitulo').textContent = f ? 'Editar Fornecedor' : 'Novo Fornecedor';
    document.getElementById('fornId').value = f?.id || '';
    document.getElementById('fornNome').value = f?.nome || '';
    document.getElementById('fornCategoria').value = f?.categoria_principal_id || '';
    document.getElementById('fornPrazo').value = f?.prazo_medio_dias || '';
    document.getElementById('fornContato').value = f?.contato || '';
    document.getElementById('fornObs').value = f?.observacao || '';
    modalForn.show();
  }

  async function salvarFornecedor(e) {
    e.preventDefault();
    const id = document.getElementById('fornId').value;
    StocklyUI.setLoading('#fornModalBody', true);
    try {
      await StocklyAPI.request(id ? `/cadastros/fornecedores/${id}` : '/cadastros/fornecedores', {
        method: id ? 'PUT' : 'POST',
        body: JSON.stringify({
          nome: document.getElementById('fornNome').value,
          categoria_principal_id: document.getElementById('fornCategoria').value,
          prazo_medio_dias: document.getElementById('fornPrazo').value,
          contato: document.getElementById('fornContato').value,
          observacao: document.getElementById('fornObs').value
        })
      });
      modalForn.hide();
      StocklyUI.toast(id ? 'Fornecedor atualizado!' : 'Fornecedor cadastrado!', 'success');
      loadSuprimentos();
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
    } finally {
      StocklyUI.setLoading('#fornModalBody', false);
    }
  }

  async function desativarFornecedor(id, nome) {
    const { confirmed } = await StocklyUI.confirm({
      title: 'Desativar fornecedor?',
      message: `O fornecedor "${nome}" será removido da lista ativa do sistema.`,
      variant: 'danger',
      confirmText: 'Sim, desativar'
    });
    if (!confirmed) return;

    try {
      await StocklyAPI.request(`/cadastros/fornecedores/${id}`, { method: 'DELETE' });
      StocklyUI.toast('Fornecedor removido da lista ativa.', 'info');
      loadSuprimentos();
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
    }
  }

  function opcoesFornecedoresHtml(selectedId = '') {
    return `<option value="">Selecione o fornecedor</option>` +
      meta.fornecedores.map(f => {
        const lbl = `${escHtml(f.nome)}${f.categoria_principal ? ` (${escHtml(f.categoria_principal)})` : ''}`;
        const sel = String(f.id) === String(selectedId) ? 'selected' : '';
        return `<option value="${f.id}" ${sel}>${lbl}</option>`;
      }).join('');
  }

  function addLinhaFornecedorInsumo(vinculo = null, unidadeEstoque = '') {
    const wrap = document.getElementById('linhasFornecedorInsumo');
    if (!wrap) return;

    const estoqueId = vinculo?.estoque_id ? String(vinculo.estoque_id) : '';
    const fornId = vinculo?.fornecedor_id ? String(vinculo.fornecedor_id) : '';
    const un = unidadeEstoque || wrap.dataset.unidade || 'un';
    const saldoTxt = estoqueId
      ? `Saldo: ${fmtQtd(vinculo.saldo_atual, un)} ${escHtml(un)}`
      : 'Novo (saldo 0)';

    const row = document.createElement('div');
    row.className = 'd-flex align-items-center gap-2 linha-forn-insumo';
    if (estoqueId) row.dataset.estoqueId = estoqueId;

    row.innerHTML = `
      <select class="form-select form-select-sm sel-forn-insumo flex-grow-1">
        ${opcoesFornecedoresHtml(fornId)}
      </select>
      <span class="badge bg-light text-secondary border fw-normal text-nowrap flex-shrink-0"
        title="Saldo atual desta posição no Estoque">${saldoTxt}</span>
      <button type="button" class="btn btn-sm btn-link text-danger p-0 flex-shrink-0"
        title="Remover vínculo"
        onclick="this.closest('.linha-forn-insumo').remove()">
        <i class="ph ph-trash fs-6"></i>
      </button>
    `;
    wrap.appendChild(row);
  }

  function abrirModalInsumo(id = null) {
    const ins = id ? meta.insumos.find(x => x.id === id) : null;
    const selForn = document.getElementById('insumoFornEstoque');
    const wrapForn = document.getElementById('wrapInsumoFornecedor');
    const wrapFornEdit = document.getElementById('wrapInsumoFornecedoresEdit');
    const linhasForn = document.getElementById('linhasFornecedorInsumo');
    const hintFornEdit = document.getElementById('insumoFornEditHint');

    document.getElementById('insumoModalTitulo').textContent = ins ? 'Editar Insumo' : 'Novo Insumo';
    document.getElementById('insumoId').value = ins?.id || '';
    document.getElementById('insumoCategoria').value = ins?.categoria_id || '';
    document.getElementById('insumoQualidade').value = ins?.material || '';
    document.getElementById('insumoNome').value = ins?.modelo || '';
    document.getElementById('insumoMedida').value = ins?.medida || '';
    document.getElementById('insumoRef').value = ins?.chapa_modelos || '';
    document.getElementById('insumoSaldoIni').value = '0';
    document.getElementById('insumoMinIni').value = '1';
    document.getElementById('insumoIniciarEstoque').checked = true;
    document.getElementById('camposEstoqueInicial').classList.remove('d-none');
    document.getElementById('blocoEstoqueInicial').classList.toggle('d-none', Boolean(ins));

    if (ins) {
      wrapForn?.classList.add('d-none');
      wrapFornEdit?.classList.remove('d-none');

      if (linhasForn) {
        linhasForn.innerHTML = '';
        linhasForn.dataset.unidade = ins.unidade_estoque || 'un';
        const vinculos = Array.isArray(ins.vinculos_estoque) ? ins.vinculos_estoque : [];

        if (vinculos.length) {
          vinculos.forEach(v => addLinhaFornecedorInsumo(v, ins.unidade_estoque));
        } else {
          addLinhaFornecedorInsumo(null, ins.unidade_estoque);
        }

        if (hintFornEdit) {
          hintFornEdit.textContent = vinculos.length
            ? 'Altere o fornecedor de cada registro, clique em Adicionar para incluir outro ou na lixeira para remover (se não houver movimentações).'
            : 'Selecione um fornecedor para vincular este insumo ao Estoque (inicia com saldo 0 e mínimo 1).';
        }
      }
    } else {
      wrapForn?.classList.remove('d-none');
      wrapFornEdit?.classList.add('d-none');
      if (selForn) {
        selForn.disabled = false;
        selForn.value = '';
      }
    }

    atualizarStepInsumoInicial();
    modalInsumo.show();
  }

  async function salvarInsumo(e) {
    e.preventDefault();
    const id = document.getElementById('insumoId').value;
    const categoriaId = document.getElementById('insumoCategoria').value;
    const material = document.getElementById('insumoQualidade').value;
    const iniciarEstoque = !id && document.getElementById('insumoIniciarEstoque').checked;

    if (!categoriaId) {
      return StocklyUI.toast('Selecione a categoria do insumo.', 'warning');
    }
    if (!material) {
      return StocklyUI.toast('Selecione o material do insumo.', 'warning');
    }

    if (iniciarEstoque) {
      const cat = meta.categorias.find(c => c.id === Number(categoriaId));
      const sIni = Number(document.getElementById('insumoSaldoIni').value);
      const mIni = Number(document.getElementById('insumoMinIni').value);
      if (cat?.unidade_estoque === 'pallet' && (!ehMultiploMeio(sIni) || !ehMultiploMeio(mIni))) {
        return StocklyUI.toast('Para pallets, informe saldo e mínimo múltiplos de 0,5.', 'warning');
      }
    }

    const payload = {
      categoria_id: categoriaId,
      material,
      modelo: document.getElementById('insumoNome').value,
      medida: document.getElementById('insumoMedida').value,
      chapa_modelos: document.getElementById('insumoRef').value,
      iniciar_estoque: iniciarEstoque,
      saldo_atual: document.getElementById('insumoSaldoIni').value,
      estoque_minimo: document.getElementById('insumoMinIni').value
    };

    if (!id) {
      payload.fornecedor_id = document.getElementById('insumoFornEstoque').value;
    } else {
      const vinculos = Array.from(document.querySelectorAll('#linhasFornecedorInsumo .linha-forn-insumo')).map(r => ({
        estoque_id: r.dataset.estoqueId ? Number(r.dataset.estoqueId) : null,
        fornecedor_id: r.querySelector('.sel-forn-insumo').value || null
      }));

      const idsForn = vinculos.map(v => v.fornecedor_id).filter(Boolean);
      if (new Set(idsForn).size !== idsForn.length) {
        return StocklyUI.toast('Não selecione o mesmo fornecedor mais de uma vez neste insumo.', 'warning');
      }

      payload.vinculos_estoque = vinculos;
    }

    StocklyUI.setLoading('#insumoModalBody', true);
    try {
      const res = await StocklyAPI.request(id ? `/cadastros/insumos/${id}` : '/cadastros/insumos', {
        method: id ? 'PUT' : 'POST',
        body: JSON.stringify(payload)
      });
      modalInsumo.hide();
      StocklyUI.toast(res?.message || (id ? 'Insumo atualizado!' : 'Insumo cadastrado!'), 'success');
      loadSuprimentos();
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
    } finally {
      StocklyUI.setLoading('#insumoModalBody', false);
    }
  }

  async function desativarInsumo(id, nome) {
    const { confirmed } = await StocklyUI.confirm({
      title: 'Desativar insumo?',
      message: `O insumo "${nome}" será removido do catálogo ativo.`,
      variant: 'danger',
      confirmText: 'Sim, desativar'
    });
    if (!confirmed) return;

    try {
      await StocklyAPI.request(`/cadastros/insumos/${id}`, { method: 'DELETE' });
      StocklyUI.toast('Insumo desativado.', 'info');
      loadSuprimentos();
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
    }
  }

  async function loadMovimentacoes() {
    StocklyUI.setLoading('#movimentacoesCard', true, 'Carregando histórico...');
    try {
      const rows = await StocklyAPI.request('/cadastros/movimentacoes');
      const tipoLabel = {
        ENTRADA_COMPRA: '<span class="badge bg-success-subtle text-success">Entrada Compra</span>',
        SAIDA_PRODUCAO: '<span class="badge bg-danger-subtle text-danger">Saída</span>',
        AJUSTE_MANUAL: '<span class="badge bg-primary-subtle text-primary">Ajuste</span>'
      };
      document.getElementById('tbMovimentacoes').innerHTML = rows.map(m => `
        <tr>
          <td class="text-nowrap text-secondary">${new Date(m.criado_em).toLocaleString('pt-BR')}</td>
          <td><strong>${m.medida || ''}</strong> ${m.modelo} ${m.material !== 'NA' ? '(' + m.material + ')' : ''}</td>
          <td>${m.fornecedor}</td>
          <td>${tipoLabel[m.tipo] || m.tipo}</td>
          <td class="fw-semibold ${m.quantidade_delta >= 0 ? 'text-success' : 'text-danger'}">
            ${fmtQtd(m.saldo_anterior, m.unidade_estoque)} → ${fmtQtd(m.saldo_posterior, m.unidade_estoque)} (${m.quantidade_delta >= 0 ? '+' : ''}${fmtQtd(m.quantidade_delta, m.unidade_estoque)} ${m.unidade_estoque})
          </td>
          <td class="text-secondary">${m.motivo || '-'}</td>
          <td>${m.usuario_nome || '-'}</td>
        </tr>
      `).join('') || `<tr><td colspan="7" class="text-center text-secondary py-4">Nenhuma movimentação registrada ainda.</td></tr>`;
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
    } finally {
      StocklyUI.setLoading('#movimentacoesCard', false);
    }
  }

  // ==================== PESQUISA GLOBAL NA BARRA SUPERIOR ====================
  function normBuscaGlobal(txt = '') {
    return String(txt || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/×/g, 'x')
      .replace(/\s*x\s*/g, 'x')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function casaBuscaGlobal(alvo, tokens) {
    if (!tokens.length) return false;
    const norm = normBuscaGlobal(alvo);
    return tokens.every(tk => norm.includes(tk));
  }

  async function garantirDadosPesquisaGlobal() {
    const agora = Date.now();
    if (buscaGlobalCache.ts && (agora - buscaGlobalCache.ts) < 45000) return;
    if (buscaGlobalCache.promise) return buscaGlobalCache.promise;

    buscaGlobalCache.promise = Promise.allSettled([
      StocklyAPI.request('/estoque'),
      StocklyAPI.request('/compras')
    ]).then(([resEst, resComp]) => {
      if (resEst.status === 'fulfilled' && Array.isArray(resEst.value)) {
        buscaGlobalCache.estoque = resEst.value;
      }
      if (resComp.status === 'fulfilled' && Array.isArray(resComp.value)) {
        buscaGlobalCache.compras = resComp.value;
        if (!comprasCache.length) comprasCache = resComp.value;
      }
      buscaGlobalCache.ts = Date.now();
    }).finally(() => {
      buscaGlobalCache.promise = null;
    });

    return buscaGlobalCache.promise;
  }

  function fecharPesquisaGlobal() {
    const drop = document.getElementById('topGlobalSearchResults');
    if (drop) drop.classList.add('d-none');
  }

  function abrirResultadoPesquisaGlobal(tipo, id) {
    const numId = Number(id);
    fecharPesquisaGlobal();
    document.getElementById('topGlobalSearch')?.blur();

    if (tipo === 'estoque') return abrirAjuste(numId);
    if (tipo === 'compra') return abrirDetalhePedido(numId);
    if (tipo === 'insumo') return abrirModalInsumo(numId);
    if (tipo === 'fornecedor') return abrirModalFornecedor(numId);
  }

  function iniciarPesquisaGlobal() {
    const wrap = document.getElementById('topSearchWrap');
    const inp = document.getElementById('topGlobalSearch');
    const clearBtn = document.getElementById('topGlobalSearchClear');
    const drop = document.getElementById('topGlobalSearchResults');
    if (!wrap || !inp || !drop) return;

    let indiceAtivo = -1;

    const atualizarAtivo = () => {
      const itens = drop.querySelectorAll('.stk-top-search-item');
      itens.forEach((el, idx) => {
        const ativo = idx === indiceAtivo;
        el.classList.toggle('is-active', ativo);
        if (ativo) el.scrollIntoView({ block: 'nearest' });
      });
    };

    const renderResultados = () => {
      const bruto = inp.value.trim();
      clearBtn?.classList.toggle('d-none', !bruto);

      if (!bruto) {
        indiceAtivo = -1;
        drop.classList.add('d-none');
        drop.innerHTML = '';
        return;
      }

      const tokens = normBuscaGlobal(bruto).split(' ').filter(Boolean);
      const carregando = Boolean(buscaGlobalCache.promise);

      const estBase = buscaGlobalCache.estoque.length ? buscaGlobalCache.estoque : estoqueCache;
      const compBase = buscaGlobalCache.compras.length ? buscaGlobalCache.compras : comprasCache;

      const estHits = estBase.filter(r =>
        casaBuscaGlobal(`${r.categoria || ''} ${r.material || ''} ${r.medida || ''} ${r.modelo || ''} ${r.fornecedor || ''} ${r.chapa_modelos || ''} ${r.observacao || ''}`, tokens)
      ).slice(0, 6);

      const compHits = compBase.filter(p => {
        const itensTxt = (p.itens || []).map(it => `${it.medida || ''} ${it.modelo || ''} ${it.material || ''}`).join(' ');
        return casaBuscaGlobal(`${p.codigo_pedido || '#' + p.id} ${p.fornecedor || ''} ${p.categoria || ''} ${p.status || ''} ${itensTxt}`, tokens);
      }).slice(0, 5);

      const insHits = (meta.insumos || []).filter(i =>
        casaBuscaGlobal(`${i.categoria || ''} ${i.material || ''} ${i.medida || ''} ${i.modelo || ''} ${i.fornecedores || ''} ${i.chapa_modelos || ''}`, tokens)
      ).slice(0, 5);

      const fornHits = (meta.fornecedores || []).filter(f =>
        casaBuscaGlobal(`${f.nome || ''} ${f.categoria_principal || ''} ${f.contato || ''} ${f.observacao || ''}`, tokens)
      ).slice(0, 4);

      const grupos = [];

      if (estHits.length) {
        grupos.push({
          titulo: 'Estoque',
          qtd: estHits.length,
          itensHtml: estHits.map(r => {
            const titulo = `${r.medida ? r.medida + ' — ' : ''}${r.modelo}${r.material && r.material !== 'NA' ? ' (' + r.material + ')' : ''}`;
            const sub = `${r.fornecedor || 'Sem fornecedor'} • Saldo: ${fmtQtd(r.saldo_atual, r.unidade_estoque)} ${r.unidade_estoque || ''}`;
            return `
              <button type="button" class="stk-top-search-item" role="option"
                onclick="StocklyApp.abrirResultadoPesquisaGlobal('estoque', ${r.estoque_id})">
                <div class="d-flex align-items-center gap-2 min-w-0">
                  <span class="stk-top-search-item-ico"><i class="ph ph-cube"></i></span>
                  <div class="min-w-0">
                    <div class="stk-top-search-item-title text-truncate">${escHtml(titulo)}</div>
                    <div class="stk-top-search-item-sub text-truncate">${escHtml(sub)}</div>
                  </div>
                </div>
                <div class="flex-shrink-0">${alertaBadge(r.estado_alerta)}</div>
              </button>
            `;
          }).join('')
        });
      }

      if (compHits.length) {
        grupos.push({
          titulo: 'Pedidos de Compra',
          qtd: compHits.length,
          itensHtml: compHits.map(p => {
            const cod = p.codigo_pedido || '#' + p.id;
            const qtdItens = (p.itens || []).length;
            const sub = `${p.categoria || ''} • ${qtdItens} ${qtdItens === 1 ? 'item' : 'itens'} • ${fmtDataBR(p.data_pedido) || '-'}`;
            return `
              <button type="button" class="stk-top-search-item" role="option"
                onclick="StocklyApp.abrirResultadoPesquisaGlobal('compra', ${p.id})">
                <div class="d-flex align-items-center gap-2 min-w-0">
                  <span class="stk-top-search-item-ico"><i class="ph ph-shopping-cart"></i></span>
                  <div class="min-w-0">
                    <div class="stk-top-search-item-title text-truncate">${escHtml(cod)} — ${escHtml(p.fornecedor || '')}</div>
                    <div class="stk-top-search-item-sub text-truncate">${escHtml(sub)}</div>
                  </div>
                </div>
                <div class="flex-shrink-0">${statusPedidoBadge(p.status)}</div>
              </button>
            `;
          }).join('')
        });
      }

      if (insHits.length) {
        grupos.push({
          titulo: 'Catálogo de Insumos',
          qtd: insHits.length,
          itensHtml: insHits.map(i => {
            const titulo = `${i.medida ? i.medida + ' — ' : ''}${i.modelo}${i.material && i.material !== 'NA' ? ' (' + i.material + ')' : ''}`;
            const sub = [i.categoria, i.fornecedores].filter(Boolean).join(' • ');
            return `
              <button type="button" class="stk-top-search-item" role="option"
                onclick="StocklyApp.abrirResultadoPesquisaGlobal('insumo', ${i.id})">
                <div class="d-flex align-items-center gap-2 min-w-0">
                  <span class="stk-top-search-item-ico"><i class="ph ph-stack"></i></span>
                  <div class="min-w-0">
                    <div class="stk-top-search-item-title text-truncate">${escHtml(titulo)}</div>
                    <div class="stk-top-search-item-sub text-truncate">${escHtml(sub || '-')}</div>
                  </div>
                </div>
                <span class="badge bg-light text-secondary border fw-normal flex-shrink-0">Editar</span>
              </button>
            `;
          }).join('')
        });
      }

      if (fornHits.length) {
        grupos.push({
          titulo: 'Fornecedores',
          qtd: fornHits.length,
          itensHtml: fornHits.map(f => {
            const sub = [f.categoria_principal, f.contato, f.prazo_medio_dias ? `${f.prazo_medio_dias} dias` : '']
              .filter(Boolean)
              .join(' • ');
            return `
              <button type="button" class="stk-top-search-item" role="option"
                onclick="StocklyApp.abrirResultadoPesquisaGlobal('fornecedor', ${f.id})">
                <div class="d-flex align-items-center gap-2 min-w-0">
                  <span class="stk-top-search-item-ico"><i class="ph ph-buildings"></i></span>
                  <div class="min-w-0">
                    <div class="stk-top-search-item-title text-truncate">${escHtml(f.nome)}</div>
                    <div class="stk-top-search-item-sub text-truncate">${escHtml(sub || 'Fornecedor ativo')}</div>
                  </div>
                </div>
                <span class="badge bg-light text-secondary border fw-normal flex-shrink-0">Abrir</span>
              </button>
            `;
          }).join('')
        });
      }

      if (!grupos.length) {
        drop.innerHTML = carregando
          ? `<div class="stk-top-search-empty d-flex align-items-center justify-content-center gap-2">
               <span class="stk-btn-spinner" aria-hidden="true">${'<span></span>'.repeat(12)}</span>
               <span>Buscando itens no Stockly...</span>
             </div>`
          : `<div class="stk-top-search-empty">
               <i class="ph ph-magnifying-glass d-block fs-4 mb-1 opacity-50"></i>
               Nenhum item encontrado para <strong>"${escHtml(bruto)}"</strong>.
             </div>`;
      } else {
        const totalVisiveis = estHits.length + compHits.length + insHits.length + fornHits.length;
        drop.innerHTML = grupos.map(g => `
          <div class="stk-top-search-group">
            <span>${g.titulo}</span>
            <span>${g.qtd}</span>
          </div>
          ${g.itensHtml}
        `).join('') + `
          <div class="stk-top-search-footer">
            <span>${totalVisiveis} ${totalVisiveis === 1 ? 'resultado exibido' : 'resultados exibidos'}${carregando ? ' • sincronizando...' : ''}</span>
            <span class="d-none d-sm-inline">↑↓ navegar • Enter abrir • Esc fechar</span>
          </div>
        `;
      }

      indiceAtivo = -1;
      drop.classList.remove('d-none');
    };

    inp.addEventListener('focus', () => {
      garantirDadosPesquisaGlobal().then(() => {
        if (inp.value.trim() && document.activeElement === inp) renderResultados();
      });
      if (inp.value.trim()) renderResultados();
    });

    inp.addEventListener('input', () => {
      if (!buscaGlobalCache.ts && !buscaGlobalCache.promise) {
        garantirDadosPesquisaGlobal().then(() => {
          if (inp.value.trim()) renderResultados();
        });
      }
      renderResultados();
    });

    inp.addEventListener('keydown', (e) => {
      const itens = drop.querySelectorAll('.stk-top-search-item');
      if (e.key === 'Escape') {
        fecharPesquisaGlobal();
        inp.blur();
        return;
      }
      if (!itens.length || drop.classList.contains('d-none')) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        indiceAtivo = (indiceAtivo + 1) % itens.length;
        atualizarAtivo();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        indiceAtivo = indiceAtivo <= 0 ? itens.length - 1 : indiceAtivo - 1;
        atualizarAtivo();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const alvo = indiceAtivo >= 0 ? itens[indiceAtivo] : itens[0];
        alvo?.click();
      }
    });

    clearBtn?.addEventListener('click', () => {
      inp.value = '';
      renderResultados();
      inp.focus();
    });

    // Fecha ao clicar fora
    document.addEventListener('click', (e) => {
      if (!wrap.contains(e.target)) fecharPesquisaGlobal();
    });

    // Atalho global Ctrl+K (ou Cmd+K) para focar a barra de pesquisa
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inp.focus();
        inp.select();
      }
    });
  }

  function iniciarBotaoLeila() {
    const btn = document.getElementById('btnLeilaFab');
    const lbl = document.getElementById('leilaFabLabel');
    if (!btn || !lbl) return;

    const STORAGE_KEY = 'stockly_leila_fab_corner';
    const CANTOS_VALIDOS = new Set(['bottom-right', 'bottom-left', 'top-right', 'top-left']);
    const FAB_SIZE = 56;

    let hoverAtivo = false;
    let introConcluida = false;
    let morphTimer = null;
    let snapTimer = null;
    let arrastando = false;
    let pointerAtivoId = null;
    let startX = 0;
    let startY = 0;
    let curLeft = 0;
    let curTop = 0;
    let cantoAlvo = 'bottom-right';

    const aplicarCanto = (canto, salvar = false) => {
      const valido = CANTOS_VALIDOS.has(canto) ? canto : 'bottom-right';
      btn.classList.remove('pos-bottom-right', 'pos-bottom-left', 'pos-top-right', 'pos-top-left');
      btn.classList.add(`pos-${valido}`);
      btn.style.left = '';
      btn.style.top = '';
      btn.style.right = '';
      btn.style.bottom = '';
      cantoAlvo = valido;
      if (salvar) {
        try { localStorage.setItem(STORAGE_KEY, valido); } catch {}
      }
    };

    // Restaura o último canto salvo pelo usuário
    try {
      const salvo = localStorage.getItem(STORAGE_KEY);
      aplicarCanto(salvo || 'bottom-right', false);
    } catch {
      aplicarCanto('bottom-right', false);
    }

    // Guia visual sutil do canto onde o botão vai encaixar
    let snapGuide = document.getElementById('leilaSnapGuide');
    if (!snapGuide) {
      snapGuide = document.createElement('div');
      snapGuide.id = 'leilaSnapGuide';
      snapGuide.className = 'stk-leila-snap-guide';
      snapGuide.setAttribute('aria-hidden', 'true');
      document.body.appendChild(snapGuide);
    }

    const getCornerCoords = (canto) => {
      const isCompact = window.innerWidth <= 576;
      const gapX = isCompact ? 16 : 24;
      const gapBottom = isCompact ? 16 : 24;
      const topbarH = document.querySelector('.stk-topbar')?.getBoundingClientRect().height || 64;
      const gapTop = Math.round(topbarH) + 14;

      const leftX = gapX;
      const rightX = Math.max(gapX, window.innerWidth - FAB_SIZE - gapX);
      const topY = gapTop;
      const bottomY = Math.max(gapTop, window.innerHeight - FAB_SIZE - gapBottom);

      if (canto === 'top-left') return { left: leftX, top: topY };
      if (canto === 'top-right') return { left: rightX, top: topY };
      if (canto === 'bottom-left') return { left: leftX, top: bottomY };
      return { left: rightX, top: bottomY };
    };

    const calcularCantoMaisProximo = (left, top) => {
      const cx = left + FAB_SIZE / 2;
      const cy = top + FAB_SIZE / 2;
      const horiz = cx < window.innerWidth / 2 ? 'left' : 'right';
      const vert = cy < window.innerHeight / 2 ? 'top' : 'bottom';
      return `${vert}-${horiz}`;
    };

    const atualizarGuiaCanto = (canto, visivel) => {
      if (!snapGuide) return;
      if (!visivel) {
        snapGuide.classList.remove('is-visible');
        return;
      }
      const pos = getCornerCoords(canto);
      snapGuide.style.left = `${pos.left}px`;
      snapGuide.style.top = `${pos.top}px`;
      snapGuide.classList.add('is-visible');
    };

    const acionarMorph = () => {
      if (arrastando) return;
      btn.classList.remove('is-morphing');
      void btn.offsetWidth;
      btn.classList.add('is-morphing');
      clearTimeout(morphTimer);
      morphTimer = setTimeout(() => btn.classList.remove('is-morphing'), 750);
    };

    const trocarTexto = (novoTexto) => {
      if (lbl.textContent === novoTexto) return;
      lbl.classList.add('is-swapping');
      setTimeout(() => {
        lbl.textContent = novoTexto;
        lbl.classList.remove('is-swapping');
      }, 220);
    };

    // Passo 1: expande exibindo "Olá, eu sou a Leila"
    setTimeout(() => {
      if (arrastando) return;
      lbl.textContent = 'Olá, eu sou a Leila';
      btn.classList.add('is-expanded');
      acionarMorph();
    }, 450);

    // Passo 2: troca suavemente para "Sua assistente virtual"
    setTimeout(() => {
      if (arrastando) return;
      trocarTexto('Sua assistente virtual');
      acionarMorph();
    }, 3000);

    // Passo 3: recolhe para o círculo; a 3ª frase só aparece no hover
    setTimeout(() => {
      introConcluida = true;
      if (arrastando) {
        lbl.textContent = 'Pergunte à Leila';
        return;
      }
      if (hoverAtivo) {
        trocarTexto('Pergunte à Leila');
        acionarMorph();
      } else {
        btn.classList.remove('is-expanded');
        acionarMorph();
        setTimeout(() => {
          if (!hoverAtivo) lbl.textContent = 'Pergunte à Leila';
        }, 500);
      }
    }, 5600);

    btn.addEventListener('mouseenter', () => {
      hoverAtivo = true;
      if (introConcluida && !arrastando) {
        lbl.textContent = 'Pergunte à Leila';
        acionarMorph();
      }
    });

    btn.addEventListener('mouseleave', () => {
      hoverAtivo = false;
      if (introConcluida && !arrastando) {
        btn.classList.remove('is-expanded');
        acionarMorph();
      }
    });

    btn.addEventListener('focus', () => {
      if (introConcluida && !arrastando) {
        lbl.textContent = 'Pergunte à Leila';
      }
    });

    // ==================== ARRASTE LIVRE COM ENCAIXE NOS 4 CANTOS ====================
    btn.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      clearTimeout(snapTimer);
      btn.classList.remove('is-snapping');
      pointerAtivoId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      arrastando = false;
    });

    btn.addEventListener('pointermove', (e) => {
      if (pointerAtivoId !== e.pointerId) return;

      const dx = e.clientX - startX;
      const dy = e.clientY - startY;

      if (!arrastando) {
        if (Math.hypot(dx, dy) < 6) return;
        arrastando = true;
        btn.classList.remove('is-expanded', 'is-morphing');
        btn.classList.add('is-dragging');
        btn.style.right = 'auto';
        btn.style.bottom = 'auto';
        try { btn.setPointerCapture(e.pointerId); } catch {}
      }

      e.preventDefault();
      const maxLeft = Math.max(8, window.innerWidth - FAB_SIZE - 8);
      const maxTop = Math.max(8, window.innerHeight - FAB_SIZE - 8);
      curLeft = Math.min(maxLeft, Math.max(8, e.clientX - FAB_SIZE / 2));
      curTop = Math.min(maxTop, Math.max(8, e.clientY - FAB_SIZE / 2));

      btn.style.left = `${curLeft}px`;
      btn.style.top = `${curTop}px`;

      cantoAlvo = calcularCantoMaisProximo(curLeft, curTop);
      atualizarGuiaCanto(cantoAlvo, true);
    });

    const finalizarArraste = (e) => {
      if (pointerAtivoId !== e.pointerId) return;
      pointerAtivoId = null;
      atualizarGuiaCanto(cantoAlvo, false);

      if (!arrastando) return;

      try { btn.releasePointerCapture(e.pointerId); } catch {}
      arrastando = false;
      ignorarCliqueLeilaFab = true;
      setTimeout(() => { ignorarCliqueLeilaFab = false; }, 350);

      const destino = getCornerCoords(cantoAlvo);
      btn.classList.remove('is-dragging');
      btn.classList.add('is-snapping');
      void btn.offsetWidth;
      btn.style.left = `${destino.left}px`;
      btn.style.top = `${destino.top}px`;

      clearTimeout(snapTimer);
      snapTimer = setTimeout(() => {
        btn.classList.remove('is-snapping');
        aplicarCanto(cantoAlvo, true);
        acionarMorph();
      }, 400);
    };

    btn.addEventListener('pointerup', finalizarArraste);
    btn.addEventListener('pointercancel', finalizarArraste);
  }

  function abrirAssistente() {
    if (ignorarCliqueLeilaFab) return;
    if (!offcanvasAssist) return;
    offcanvasAssist.show();
    carregarAssistente();
    carregarChipsAssistente();
    carregarFrasesPlaceholderChat();
  }

  function iniciarSwipeChatLeila() {
    const offEl = document.getElementById('offcanvasAssistente');
    if (!offEl) return;

    const EDGE_ZONE = 36; // largura em px da borda direita que ativa o swipe para abrir
    let modo = null;      // 'open' | 'close' | null
    let ativo = false;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let startTime = 0;
    let panelW = 0;
    let cancelTimer = null;

    const limparClassesSwipe = () => {
      offEl.classList.remove('is-swipe-preview', 'is-swipe-cancel', 'is-swiping-close');
      offEl.style.transform = '';
    };

    offEl.addEventListener('shown.bs.offcanvas', limparClassesSwipe);
    offEl.addEventListener('hidden.bs.offcanvas', limparClassesSwipe);

    const estaEmScrollHorizontal = (target) => {
      let el = target;
      while (el && el !== offEl && el !== document.body) {
        if (el.matches?.('.table-responsive, #assistChips') && el.scrollWidth > el.clientWidth + 4) {
          return true;
        }
        el = el.parentElement;
      }
      return false;
    };

    document.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      if (document.querySelector('.modal.show') || document.querySelector('#mobileNav.show')) return;

      const t = e.touches[0];
      const aberto = offEl.classList.contains('show');

      modo = null;
      ativo = false;
      startX = t.clientX;
      startY = t.clientY;
      lastX = t.clientX;
      startTime = Date.now();

      if (!aberto) {
        // Ignora se o toque começou no botão flutuante da Leila (arraste do botão)
        if (e.target.closest?.('#btnLeilaFab')) return;
        if (window.innerWidth - t.clientX <= EDGE_ZONE) {
          modo = 'open';
          panelW = offEl.getBoundingClientRect().width || Math.min(540, window.innerWidth);
        }
      } else if (offEl.contains(e.target)) {
        if (e.target.closest?.('input, textarea, select')) return;
        if (estaEmScrollHorizontal(e.target)) return;
        modo = 'close';
        panelW = offEl.getBoundingClientRect().width || Math.min(540, window.innerWidth);
      }
    }, { passive: true });

    document.addEventListener('touchmove', (e) => {
      if (!modo || e.touches.length !== 1) return;

      const t = e.touches[0];
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;
      lastX = t.clientX;

      if (!ativo) {
        // Se o usuário estiver rolando verticalmente, libera o gesto
        if (Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx)) {
          modo = null;
          return;
        }

        if (modo === 'open' && dx < -10 && Math.abs(dx) > Math.abs(dy) * 1.25) {
          clearTimeout(cancelTimer);
          ativo = true;
          offEl.classList.remove('is-swipe-cancel');
          offEl.classList.add('is-swipe-preview');
        } else if (modo === 'close' && dx > 12 && dx > Math.abs(dy) * 1.35) {
          ativo = true;
          offEl.classList.add('is-swiping-close');
        } else {
          return;
        }
      }

      e.preventDefault();
      if (modo === 'open') {
        const offset = Math.max(0, Math.min(panelW, panelW + dx));
        offEl.style.transform = `translateX(${offset}px)`;
      } else if (modo === 'close') {
        const offset = Math.max(0, Math.min(panelW, dx));
        offEl.style.transform = `translateX(${offset}px)`;
      }
    }, { passive: false });

    const finalizarSwipe = () => {
      if (!modo) return;
      const modoAtual = modo;
      const estavaAtivo = ativo;
      const dx = lastX - startX;
      const elapsed = Math.max(1, Date.now() - startTime);
      const velocidade = Math.abs(dx) / elapsed;

      modo = null;
      ativo = false;

      if (!estavaAtivo) return;

      if (modoAtual === 'open') {
        const deveAbrir = Math.abs(dx) >= Math.min(80, panelW * 0.22) || (dx < -30 && velocidade > 0.35);

        if (deveAbrir) {
          offEl.classList.remove('is-swipe-preview');
          void offEl.offsetWidth;
          offEl.style.transform = '';
          abrirAssistente();
          // Já abre diretamente na aba "Converse com Leila"
          document.querySelector('#assistTabs [data-bs-target="#assistTabChat"]')?.click();
        } else {
          offEl.classList.remove('is-swipe-preview');
          offEl.classList.add('is-swipe-cancel');
          void offEl.offsetWidth;
          offEl.style.transform = '';
          clearTimeout(cancelTimer);
          cancelTimer = setTimeout(() => offEl.classList.remove('is-swipe-cancel'), 400);
        }
      } else if (modoAtual === 'close') {
        const deveFechar = dx >= Math.min(95, panelW * 0.25) || (dx > 35 && velocidade > 0.35);
        offEl.classList.remove('is-swiping-close');
        void offEl.offsetWidth;
        offEl.style.transform = '';
        if (deveFechar) {
          offcanvasAssist?.hide();
        }
      }
    };

    document.addEventListener('touchend', finalizarSwipe, { passive: true });
    document.addEventListener('touchcancel', finalizarSwipe, { passive: true });
  }

  async function carregarHistoricoChat() {
    const feed = document.getElementById('chatMessages');
    if (!feed) return;
    try {
      const historico = await StocklyAPI.request('/assistente/chat/historico?limite=20');
      historicoChatCarregado = true;
      if (!Array.isArray(historico) || !historico.length) return;

      feed.innerHTML = '';
      for (const item of historico) {
        feed.appendChild(criarBolhaUsuario(item.pergunta));

        const { node } = criarBolhaBot(item);
        feed.appendChild(node);
      }
      feed.scrollTop = feed.scrollHeight;
    } catch (err) {
      console.warn('Aviso ao carregar histórico do chat:', err.message);
    }
  }

  async function carregarAssistente() {
    StocklyUI.setLoading('#assistenteBody', true, 'Analisando Stockly e Ecoflow...');
    try {
      assistData = await StocklyAPI.request('/assistente/sugestoes');
      const urgentes = (assistData.totais.criticas || 0) + (assistData.totais.altas || 0);
      const fabBadge = document.getElementById('fabAssistBadge');
      if (fabBadge) {
        fabBadge.textContent = urgentes;
        fabBadge.classList.toggle('d-none', urgentes === 0);
      }
      renderAssistente();
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
    } finally {
      StocklyUI.setLoading('#assistenteBody', false);
    }
  }

  function atualizarVisibilidadeChips() {
    const wrap = document.getElementById('assistChips');
    if (!wrap) return;
    const inp = document.getElementById('chatInput');
    const temTexto = Boolean(inp && inp.value.trim().length > 0);
    const jaConversou = Boolean(document.querySelector('#chatMessages .stk-msg.user'));
    const esconder = temTexto || jaConversou || !wrap.children.length;
    wrap.classList.toggle('is-hidden', esconder);
  }

  function embaralharArray(lista = []) {
    const arr = [...lista];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function proximaFrasePlaceholder() {
    if (!chatPlaceholderFila.length) {
      const novaFila = embaralharArray(chatPlaceholderLista);
      // Evita repetir imediatamente a última frase exibida no ciclo anterior
      if (novaFila.length > 1 && novaFila[0] === chatPlaceholderUltima) {
        [novaFila[0], novaFila[1]] = [novaFila[1], novaFila[0]];
      }
      chatPlaceholderFila = novaFila;
    }
    const proxima = chatPlaceholderFila.shift() || 'Qual chapa faz a caixa MALETA GG?';
    chatPlaceholderUltima = proxima;
    return `Ex: ${proxima}`;
  }

  function atualizarSugestoesPlaceholderChat(novasFrases = []) {
    const extraidas = (Array.isArray(novasFrases) ? novasFrases : [])
      .map(item => String(typeof item === 'string' ? item : (item?.pergunta || '')).trim())
      .filter(f => f.length >= 8);

    if (!extraidas.length) return;

    const vistas = new Set(chatPlaceholderLista.map(f => f.toLowerCase()));
    let adicionou = false;
    for (const f of extraidas) {
      const k = f.toLowerCase();
      if (!vistas.has(k)) {
        vistas.add(k);
        chatPlaceholderLista.push(f);
        adicionou = true;
      }
    }

    if (adicionou) {
      // Mistura as novas frases aprendidas na fila atual sem repetir a última
      chatPlaceholderFila = embaralharArray(
        chatPlaceholderLista.filter(f => f !== chatPlaceholderUltima)
      );
    }
  }

  async function carregarFrasesPlaceholderChat() {
    try {
      const frases = await StocklyAPI.request('/assistente/frases-placeholder');
      if (Array.isArray(frases) && frases.length) {
        chatPlaceholderLista = frases;
        chatPlaceholderFila = embaralharArray(
          frases.filter(f => f !== chatPlaceholderUltima)
        );
        chatPlaceholderCarregado = true;
      }
    } catch (err) {
      console.warn('Aviso ao carregar frases dinâmicas do chat:', err.message);
    }
  }

  function pararPlaceholderDinamicoChat() {
    if (chatPlaceholderTimer) {
      clearTimeout(chatPlaceholderTimer);
      chatPlaceholderTimer = null;
    }
  }

  function iniciarPlaceholderDinamicoChat() {
    pararPlaceholderDinamicoChat();
    const inp = document.getElementById('chatInput');
    const offEl = document.getElementById('offcanvasAssistente');
    if (!inp || !chatPlaceholderLista.length) return;

    if (!chatPlaceholderCarregado) {
      carregarFrasesPlaceholderChat();
    }

    // Sempre pega uma frase nova da fila embaralhada ao abrir o chat
    chatPlaceholderState = {
      frase: proximaFrasePlaceholder(),
      charIdx: 4,
      fase: 'digitando',
      piscadasRestantes: 0,
      cursorVisivel: true
    };
    inp.placeholder = 'Ex: |';

    const tick = () => {
      if (!offEl?.classList.contains('show')) {
        chatPlaceholderTimer = null;
        return;
      }

      if (inp.value.trim().length > 0) {
        chatPlaceholderTimer = setTimeout(tick, 700);
        return;
      }

      const st = chatPlaceholderState;

      if (st.fase === 'digitando') {
        st.charIdx++;
        inp.placeholder = `${st.frase.slice(0, st.charIdx)}|`;

        if (st.charIdx >= st.frase.length) {
          st.fase = 'pausa_cheia';
          st.piscadasRestantes = 8; // ~4,2s piscando o cursor antes de apagar
          st.cursorVisivel = true;
          chatPlaceholderTimer = setTimeout(tick, 520);
        } else {
          // Pequena variação no ritmo para parecer digitação humana
          const velocidade = 48 + Math.floor(Math.random() * 38);
          chatPlaceholderTimer = setTimeout(tick, velocidade);
        }
        return;
      }

      if (st.fase === 'pausa_cheia') {
        st.cursorVisivel = !st.cursorVisivel;
        inp.placeholder = `${st.frase}${st.cursorVisivel ? '|' : ''}`;
        st.piscadasRestantes--;

        if (st.piscadasRestantes <= 0) {
          st.fase = 'apagando';
          chatPlaceholderTimer = setTimeout(tick, 180);
        } else {
          chatPlaceholderTimer = setTimeout(tick, 520);
        }
        return;
      }

      if (st.fase === 'apagando') {
        st.charIdx--;
        const trecho = st.charIdx > 4 ? st.frase.slice(0, st.charIdx) : 'Ex: ';
        inp.placeholder = `${trecho}|`;

        if (st.charIdx <= 4) {
          st.fase = 'pausa_vazia';
          st.piscadasRestantes = 3; // ~1,3s piscando antes da próxima sugestão
          st.cursorVisivel = true;
          chatPlaceholderTimer = setTimeout(tick, 440);
        } else {
          chatPlaceholderTimer = setTimeout(tick, 28);
        }
        return;
      }

      // fase === 'pausa_vazia'
      st.cursorVisivel = !st.cursorVisivel;
      inp.placeholder = `Ex: ${st.cursorVisivel ? '|' : ''}`;
      st.piscadasRestantes--;

      if (st.piscadasRestantes <= 0) {
        st.frase = proximaFrasePlaceholder();
        st.charIdx = 4;
        st.fase = 'digitando';
        st.cursorVisivel = true;
        chatPlaceholderTimer = setTimeout(tick, 220);
      } else {
        chatPlaceholderTimer = setTimeout(tick, 440);
      }
    };

    chatPlaceholderTimer = setTimeout(tick, 450);
  }

  async function carregarChipsAssistente() {
    const wrap = document.getElementById('assistChips');
    if (!wrap) return;
    try {
      const chips = await StocklyAPI.request('/assistente/chips');
      atualizarSugestoesPlaceholderChat(chips);
      const limite = window.innerWidth <= 576 ? 2 : 3;
      const selecionados = (Array.isArray(chips) ? chips : []).slice(0, limite);

      const iconeOrigem = {
        frequente: 'ph-fire text-warning',
        alerta: 'ph-warning-circle text-danger',
        padrao: 'ph-brain text-success',
        base: 'ph-sparkle text-primary'
      };
      wrap.innerHTML = selecionados.map(c => `
        <button type="button" class="stk-chip d-inline-flex align-items-center gap-1"
          onclick="StocklyApp.perguntarRapido('${escAttr(c.pergunta)}')"
          title="${escAttr(c.pergunta)}">
          <i class="ph-fill ${iconeOrigem[c.origem] || iconeOrigem.base}"></i>
          <span>${escHtml(c.label)}</span>
        </button>
      `).join('');

      atualizarVisibilidadeChips();
    } catch (err) {
      console.warn('Aviso ao carregar chips:', err.message);
    }
  }

  function renderAssistente() {
    if (!assistData) return;
    const eco = assistData.ecoflow;
    const seta =
      eco.variacao_pct > 0
        ? 'ph-trend-up text-success'
        : eco.variacao_pct < 0
          ? 'ph-trend-down text-danger'
          : 'ph-minus text-secondary';

    document.getElementById('assistEcoBox').innerHTML = `
      <div class="d-flex justify-content-between align-items-center mb-2">
        <span class="small fw-semibold text-uppercase text-secondary">Pulso de Demanda • Ecoflow</span>
        <span class="badge ${eco.conectado ? 'bg-success-subtle text-success' : 'bg-secondary-subtle text-secondary'}">
          ${eco.conectado ? 'Sincronizado' : 'Offline'}
        </span>
      </div>
      <div class="d-flex justify-content-between align-items-end">
        <div>
          <div class="fs-5 font-display fw-bold">${Number(eco.vol_30d).toLocaleString('pt-BR')} <span class="fs-6 fw-normal text-secondary">un. (30d)</span></div>
          <div class="small text-secondary">30 dias anteriores: ${Number(eco.vol_30d_anterior).toLocaleString('pt-BR')} un.</div>
        </div>
        <div class="text-end">
          <div class="fw-semibold d-flex align-items-center justify-content-end gap-1">
            <i class="ph-bold ${seta}"></i>
            <span>${eco.variacao_pct > 0 ? '+' : ''}${eco.variacao_pct}%</span>
          </div>
          <div class="small text-secondary">Fator compra: <strong>${eco.fator_demanda}x</strong></div>
        </div>
      </div>
    `;

    const lista = assistData.recomendacoes.filter(r => {
      if (assistFiltro === 'COMPRAR_AGORA') return ['CRITICA', 'ALTA', 'ATENCAO'].includes(r.prioridade);
      if (assistFiltro === 'EM_TRANSITO') return r.prioridade === 'EM_TRANSITO';
      return true;
    });

    const prioBadge = {
      CRITICA: '<span class="badge bg-danger-subtle text-danger">Crítico</span>',
      ALTA: '<span class="badge bg-warning-subtle text-warning-emphasis">Comprar</span>',
      ATENCAO: '<span class="badge bg-info-subtle text-info-emphasis">Atenção</span>',
      EM_TRANSITO: '<span class="badge bg-primary-subtle text-primary">Em Trânsito</span>'
    };

    document.getElementById('assistLista').innerHTML = lista.length ? lista.map(r => `
      <div class="stk-sugestao-card ${r.prioridade}">
        <div class="d-flex justify-content-between align-items-start gap-2 mb-1">
          <div>
            <div class="fw-semibold small">
              ${r.medida ? r.medida + ' — ' : ''}${r.modelo}
              ${r.material !== 'NA' ? `<span class="badge bg-light text-dark border ms-1">${r.material}</span>` : ''}
            </div>
            <div class="text-secondary" style="font-size:0.76rem;">${r.categoria} • Estoque atual: ${r.fornecedor}</div>
          </div>
          ${prioBadge[r.prioridade]}
        </div>

        <p class="small text-secondary mb-2">${r.justificativa}</p>

        ${r.ref_ecoflow ? `
          <div class="small bg-light rounded-2 px-2 py-1 mb-2 text-secondary">
            <i class="ph ph-tag text-success"></i>
            Ref. Ecoflow (${r.ref_ecoflow.modelo}): <strong>${r.ref_ecoflow.fornecedor || 'Fornecedor'}</strong> — R$ ${r.ref_ecoflow.preco.toFixed(2)}
          </div>
        ` : ''}

        <div class="d-flex justify-content-between align-items-center pt-2 border-top">
          <div class="small">
            Sugestão: <strong class="text-dark">${Number(r.qtd_sugerida).toLocaleString('pt-BR')} ${r.unidade_compra}</strong>
          </div>
          ${r.prioridade !== 'EM_TRANSITO' ? `
            <button class="btn btn-stockly btn-sm py-1 px-2"
              onclick="StocklyApp.gerarPedidoSugerido(${r.categoria_id}, ${r.fornecedor_id || 0}, ${r.insumo_id}, ${r.qtd_sugerida})">
              <i class="ph ph-shopping-cart-simple"></i> Gerar Pedido
            </button>
          ` : `<span class="small text-primary fw-medium"><i class="ph ph-truck"></i> Aguardando entrega</span>`}
        </div>
      </div>
    `).join('') : `<div class="text-center text-secondary py-5 small">Nenhuma sugestão nesta categoria.</div>`;
  }

  function formatarTextoBot(texto = '') {
    return escHtml(texto)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/\n/g, '<br>');
  }

  function limparMarkdownTexto(texto = '') {
    return String(texto || '')
      .replace(/\*\*(.+?)\*\*/g, '$1')
      .replace(/\*(.+?)\*/g, '$1')
      .trim();
  }

  function formatarBlocoParaCopia(bloco = {}) {
    const partes = [];
    const txt = limparMarkdownTexto(bloco.resposta || '');
    if (txt) partes.push(txt);

    if (bloco.tabela?.colunas?.length && bloco.tabela?.linhas?.length) {
      const linhasValidas = bloco.tabela.linhas.filter(
        l => !l.every(v => v === '' || v === null || v === undefined)
      );
      if (linhasValidas.length) {
        const cab = bloco.tabela.colunas.join(' | ');
        const corpo = linhasValidas.map(l => l.map(v => v ?? '-').join(' | ')).join('\n');
        partes.push(`${cab}\n${corpo}`);
      }
    }
    return partes.join('\n\n');
  }

  function extrairTextoCopiaBot(data = {}) {
    if (Array.isArray(data.sub_respostas) && data.sub_respostas.length >= 2) {
      return data.sub_respostas
        .map(sub => {
          const titulo = `${sub.indice}. ${sub.pergunta || ''}`.trim();
          const corpo = formatarBlocoParaCopia(sub);
          return corpo ? `${titulo}\n${corpo}` : titulo;
        })
        .filter(Boolean)
        .join('\n\n');
    }
    return formatarBlocoParaCopia(data);
  }

  function criarBolhaUsuario(texto = '') {
    const bubble = document.createElement('div');
    bubble.className = 'stk-msg user has-copy';
    bubble.dataset.copyText = String(texto || '');
    bubble.innerHTML = `
      <div class="stk-msg-actions">
        <button type="button" class="stk-msg-action-btn"
          onclick="StocklyApp.copiarMensagemChat(this)"
          title="Copiar mensagem"
          aria-label="Copiar mensagem">
          <i class="ph ph-copy"></i>
        </button>
      </div>
      <div>${escHtml(texto).replace(/\n/g, '<br>')}</div>
    `;
    return bubble;
  }

  async function copiarMensagemChat(btn) {
    const msgEl = btn?.closest?.('.stk-msg');
    const texto = (msgEl?.dataset?.copyText || msgEl?.innerText || '').trim();
    if (!texto) return;

    let copiado = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(texto);
        copiado = true;
      }
    } catch {}

    if (!copiado) {
      try {
        const ta = document.createElement('textarea');
        ta.value = texto;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        ta.style.pointerEvents = 'none';
        document.body.appendChild(ta);
        ta.select();
        copiado = document.execCommand('copy');
        ta.remove();
      } catch {}
    }

    if (!copiado) {
      return StocklyUI.toast('Não foi possível copiar a mensagem.', 'warning');
    }

    const ico = btn.querySelector('i');
    if (ico) ico.className = 'ph-bold ph-check';
    btn.classList.add('is-copied');
    clearTimeout(btn._copyTimer);
    btn._copyTimer = setTimeout(() => {
      if (ico) ico.className = 'ph ph-copy';
      btn.classList.remove('is-copied');
    }, 1800);

    StocklyUI.toast('Mensagem copiada!', 'success', 1600);
  }

  function criarBolhaBot(data) {
    const msgId = `msg_${++respostaChatSeq}`;
    const stInicial = data.status_feedback || null;
    respostasChatMap.set(msgId, { ...data, msgId, statusFeedback: stInicial });

    const botBubble = document.createElement('div');
    botBubble.className = 'stk-msg bot has-feedback';
    botBubble.dataset.msgId = msgId;
    botBubble.dataset.copyText = extrairTextoCopiaBot(data);

    const btnCls = stInicial === 'APROVADA'
      ? 'is-approved'
      : (stInicial === 'CORRIGIDA' ? 'is-corrected' : '');
    const btnIco = stInicial === 'APROVADA'
      ? 'ph-fill ph-check-circle'
      : (stInicial === 'CORRIGIDA' ? 'ph-fill ph-sparkle' : 'ph-bold ph-question');
    const btnTitle = stInicial === 'APROVADA'
      ? 'Resposta aprovada (clique para revisar)'
      : (stInicial === 'CORRIGIDA'
        ? 'Correção ensinada à Leila (clique para editar)'
        : 'Aprovar ou corrigir esta resposta da Leila');

    let html = `
      <div class="stk-msg-actions">
        <button type="button" class="stk-msg-action-btn"
          onclick="StocklyApp.copiarMensagemChat(this)"
          title="Copiar resposta"
          aria-label="Copiar resposta">
          <i class="ph ph-copy"></i>
        </button>
        <button type="button" class="stk-msg-help-btn ${btnCls}" id="fbBtn_${msgId}"
          onclick="StocklyApp.abrirFeedbackLeila('${msgId}')"
          title="${btnTitle}"
          aria-label="Aprovar ou corrigir resposta">
          <i class="${btnIco}"></i>
        </button>
      </div>
      `;

    const renderBlocoResposta = (bloco) => {
      let bHtml = `<div>${formatarTextoBot(bloco.resposta || '')}</div>`;

      if (Array.isArray(bloco.fichas_facas) && bloco.fichas_facas.length) {
        const renderCampoFaca = (label, valor, full = false) => {
          const vazio = !valor || valor === 'Não informado' || valor === '-';
          return `
            <div class="stk-faca-field ${full ? 'full' : ''}">
              <div class="stk-faca-lbl">${escHtml(label)}</div>
              <div class="stk-faca-val ${vazio ? 'is-empty' : ''}">${escHtml(vazio ? 'Não informado' : valor)}</div>
            </div>
          `;
        };
        bHtml += `
          <div class="stk-faca-list">
            ${bloco.fichas_facas.map(f => {
          const badgeCls = f.categoria_norm === 'plana'
            ? 'plana'
            : (f.categoria_norm === 'rotativa' ? 'rotativa' : 'outro');
          const subFoto = [f.categoria, f.configuracao, f.componente, f.medida]
            .filter(v => v && v !== 'Não informado')
            .join(' • ');
          const chapasHtml = Array.isArray(f.chapas_utilizadas) && f.chapas_utilizadas.length
            ? `<div class="stk-faca-chapas-wrap">${f.chapas_utilizadas.map(ch => `<span class="stk-faca-chapa-tag">${escHtml(ch)}</span>`).join('')}</div>`
            : `<div class="stk-faca-val is-empty">Não informado</div>`;
          return `
                <div class="stk-faca-card">
                  <div class="stk-faca-head">
                    <div class="stk-faca-title">${escHtml(f.titulo || f.modelo || 'Faca')}</div>
                    <span class="stk-faca-badge ${badgeCls}">${escHtml(f.categoria || '-')}</span>
                  </div>
                  ${f.foto_url ? `
                    <div class="stk-faca-media" role="button" tabindex="0"
                      onclick="StocklyApp.abrirImagemLeila('${escAttr(f.foto_url)}', '${escAttr(f.titulo || 'Faca')}', '${escAttr(subFoto)}')"
                      title="Clique para ampliar a foto">
                      <img src="${escAttr(f.foto_url)}" alt="${escAttr(f.titulo || 'Faca')}" loading="lazy"
                        onerror="this.parentElement.outerHTML='<div class=&quot;stk-chat-img-fallback&quot;><i class=&quot;ph ph-image-broken fs-5&quot;></i><span>Foto indisponível</span></div>'">
                      <span class="stk-faca-zoom-hint"><i class="ph ph-magnifying-glass-plus"></i> Ampliar</span>
                    </div>
                  ` : ''}
                  <div class="stk-faca-grid">
                    ${renderCampoFaca('Modelo', f.modelo)}
                    ${renderCampoFaca('Tam. Referência', f.tamanho_referencia)}
                    ${renderCampoFaca('Medida', f.medida)}
                    ${renderCampoFaca('Versão', f.versao)}
                    ${renderCampoFaca('Componente', f.componente)}
                    ${renderCampoFaca('Configuração', f.configuracao)}
                    ${renderCampoFaca('Utilização', f.utilizacao, true)}
                    <div class="stk-faca-field full">
                      <div class="stk-faca-lbl">Chapas Utilizadas</div>
                      ${chapasHtml}
                    </div>
                  </div>
                </div>
              `;
        }).join('')}
          </div>
        `;
      }

      if (Array.isArray(bloco.imagens) && bloco.imagens.length) {
        const singleCls = bloco.imagens.length === 1 ? 'single' : '';
        bHtml += `
          <div class="stk-chat-gallery ${singleCls}">
            ${bloco.imagens.map(img => `
              <div class="stk-chat-img-card" role="button" tabindex="0"
                onclick="StocklyApp.abrirImagemLeila('${escAttr(img.url)}', '${escAttr(img.titulo || 'Faca')}', '${escAttr(img.subtitulo || '')}')"
                title="Clique para ampliar">
                <img class="stk-chat-img-thumb" src="${escAttr(img.url)}" alt="${escAttr(img.titulo || 'Faca')}" loading="lazy"
                  onerror="this.outerHTML='<div class=&quot;stk-chat-img-fallback&quot;><i class=&quot;ph ph-image-broken fs-4&quot;></i><span>Imagem indisponível</span></div>'">
                <div class="stk-chat-img-caption">
                  <div class="stk-chat-img-title">${escHtml(img.titulo || 'Faca')}</div>
                  ${img.subtitulo ? `<div class="stk-chat-img-sub">${escHtml(img.subtitulo)}</div>` : ''}
                </div>
              </div>
            `).join('')}
          </div>
        `;
      }

      if (bloco.tabela && bloco.tabela.linhas?.length) {
        bHtml += `
          <div class="table-responsive mt-2">
            <table class="table table-sm table-bordered align-middle mb-0" style="font-size:0.76rem;">
              <thead class="table-light">
                <tr>${bloco.tabela.colunas.map(c => `<th>${escHtml(c)}</th>`).join('')}</tr>
              </thead>
              <tbody>
                ${bloco.tabela.linhas.map(l =>
          l.every(v => v === '' || v === null || v === undefined)
            ? `<tr class="stk-table-sep"><td colspan="${bloco.tabela.colunas.length}"></td></tr>`
            : `<tr>${l.map(v => `<td>${escHtml(v)}</td>`).join('')}</tr>`
        ).join('')}
              </tbody>
            </table>
          </div>
        `;
      }

      let bRepId = null;
      if (bloco.relatorio && bloco.relatorio.linhas?.length) {
        bRepId = `rep_${++relatorioSeq}`;
        relatoriosChat.set(bRepId, {
          ...bloco.relatorio,
          colunasAtivas: bloco.relatorio.colunas.map((_, idx) => idx)
        });
      }

      if (bRepId && bloco.relatorio.colunas.length > 1) {
        const cols = bloco.relatorio.colunas;
        bHtml += `
          <div class="mt-2 pt-2 border-top" id="cols_${bRepId}">
            <div class="d-flex justify-content-between align-items-center mb-1">
              <span class="text-secondary fw-medium" style="font-size:0.7rem;">
                <i class="ph ph-columns"></i> Colunas no relatório (<span class="stk-rep-count">${cols.length}/${cols.length}</span>):
              </span>
              <button type="button" class="btn btn-link btn-sm p-0 text-decoration-none d-none stk-rep-reset"
                style="font-size:0.7rem;"
                onclick="StocklyApp.restaurarColunasRelatorio('${bRepId}')">
                Restaurar todas
              </button>
            </div>
            <div class="d-flex flex-wrap gap-1">
              ${cols.map((col, idx) => `
                <button type="button" class="stk-col-pill active" data-col-idx="${idx}"
                  onclick="StocklyApp.alternarColunaRelatorio('${bRepId}', ${idx})"
                  title="Clique para remover ou incluir esta coluna">
                  <span>${escHtml(col)}</span>
                  <i class="ph-bold ph-x"></i>
                </button>
              `).join('')}
            </div>
          </div>
        `;
      }

      if (bRepId || bloco.acoes?.length) {
        bHtml += `<div class="d-flex flex-wrap gap-2 mt-2 pt-2 border-top">`;
        if (bRepId) {
          bHtml += `
            <button type="button" class="btn btn-outline-success btn-sm py-1 px-2 d-inline-flex align-items-center gap-1"
              onclick="StocklyApp.baixarRelatorioChat('${bRepId}', 'excel')">
              <i class="ph ph-file-xls fs-6"></i> Excel
            </button>
            <button type="button" class="btn btn-outline-danger btn-sm py-1 px-2 d-inline-flex align-items-center gap-1"
              onclick="StocklyApp.baixarRelatorioChat('${bRepId}', 'pdf')">
              <i class="ph ph-file-pdf fs-6"></i> PDF
            </button>
          `;
        }
        if (bloco.acoes?.length) {
          bHtml += bloco.acoes.map(a => `
            <button type="button" class="btn btn-stockly btn-sm py-1 px-2 d-inline-flex align-items-center gap-1"
              onclick="StocklyApp.gerarPedidoSugerido(${a.categoria_id}, ${a.fornecedor_id}, ${a.insumo_id}, ${a.qtd_sugerida})">
              <i class="ph ph-shopping-cart-simple"></i> ${escHtml(a.label)}
            </button>
          `).join('');
        }
        bHtml += `</div>`;
      }

      return { bHtml, bRepId };
    };

    if (Array.isArray(data.sub_respostas) && data.sub_respostas.length >= 2) {
      let primeiroRepId = null;
      for (const sub of data.sub_respostas) {
        const { bHtml, bRepId } = renderBlocoResposta(sub);
        if (!primeiroRepId && bRepId) primeiroRepId = bRepId;
        html += `
          <div class="stk-multi-section">
            <div class="stk-multi-title">
              <span class="stk-multi-num">${sub.indice}</span>
              <span>${escHtml(sub.pergunta || '')}</span>
            </div>
            ${bHtml}
          </div>
        `;
      }
      botBubble.innerHTML = html;
      return { node: botBubble, repId: primeiroRepId };
    }

    html += `<div>${formatarTextoBot(data.resposta || '')}</div>`;

    if (Array.isArray(data.fichas_facas) && data.fichas_facas.length) {
      const renderCampoFaca = (label, valor, full = false) => {
        const vazio = !valor || valor === 'Não informado' || valor === '-';
        return `
          <div class="stk-faca-field ${full ? 'full' : ''}">
            <div class="stk-faca-lbl">${escHtml(label)}</div>
            <div class="stk-faca-val ${vazio ? 'is-empty' : ''}">${escHtml(vazio ? 'Não informado' : valor)}</div>
          </div>
        `;
      };

      html += `
        <div class="stk-faca-list">
          ${data.fichas_facas.map(f => {
        const badgeCls = f.categoria_norm === 'plana'
          ? 'plana'
          : (f.categoria_norm === 'rotativa' ? 'rotativa' : 'outro');
        const subFoto = [f.categoria, f.configuracao, f.componente, f.medida]
          .filter(v => v && v !== 'Não informado')
          .join(' • ');
        const chapasHtml = Array.isArray(f.chapas_utilizadas) && f.chapas_utilizadas.length
          ? `<div class="stk-faca-chapas-wrap">${f.chapas_utilizadas.map(ch => `<span class="stk-faca-chapa-tag">${escHtml(ch)}</span>`).join('')}</div>`
          : `<div class="stk-faca-val is-empty">Não informado</div>`;

        return `
              <div class="stk-faca-card">
                <div class="stk-faca-head">
                  <div class="stk-faca-title">${escHtml(f.titulo || f.modelo || 'Faca')}</div>
                  <span class="stk-faca-badge ${badgeCls}">${escHtml(f.categoria || '-')}</span>
                </div>
                ${f.foto_url ? `
                  <div class="stk-faca-media" role="button" tabindex="0"
                    onclick="StocklyApp.abrirImagemLeila('${escAttr(f.foto_url)}', '${escAttr(f.titulo || 'Faca')}', '${escAttr(subFoto)}')"
                    onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();StocklyApp.abrirImagemLeila('${escAttr(f.foto_url)}', '${escAttr(f.titulo || 'Faca')}', '${escAttr(subFoto)}');}"
                    title="Clique para ampliar a foto">
                    <img src="${escAttr(f.foto_url)}" alt="${escAttr(f.titulo || 'Faca')}" loading="lazy"
                      onerror="this.parentElement.outerHTML='<div class=&quot;stk-chat-img-fallback&quot;><i class=&quot;ph ph-image-broken fs-5&quot;></i><span>Foto indisponível</span></div>'">
                    <span class="stk-faca-zoom-hint"><i class="ph ph-magnifying-glass-plus"></i> Ampliar</span>
                  </div>
                ` : ''}
                <div class="stk-faca-grid">
                  ${renderCampoFaca('Modelo', f.modelo)}
                  ${renderCampoFaca('Tam. Referência', f.tamanho_referencia)}
                  ${renderCampoFaca('Medida', f.medida)}
                  ${renderCampoFaca('Versão', f.versao)}
                  ${renderCampoFaca('Componente', f.componente)}
                  ${renderCampoFaca('Configuração', f.configuracao)}
                  ${renderCampoFaca('Utilização', f.utilizacao, true)}
                  <div class="stk-faca-field full">
                    <div class="stk-faca-lbl">Chapas Utilizadas</div>
                    ${chapasHtml}
                  </div>
                </div>
              </div>
            `;
      }).join('')}
        </div>
      `;
    }

    if (Array.isArray(data.imagens) && data.imagens.length) {
      const singleCls = data.imagens.length === 1 ? 'single' : '';
      html += `
        <div class="stk-chat-gallery ${singleCls}">
          ${data.imagens.map(img => `
            <div class="stk-chat-img-card" role="button" tabindex="0"
              onclick="StocklyApp.abrirImagemLeila('${escAttr(img.url)}', '${escAttr(img.titulo || 'Faca')}', '${escAttr(img.subtitulo || '')}')"
              onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();StocklyApp.abrirImagemLeila('${escAttr(img.url)}', '${escAttr(img.titulo || 'Faca')}', '${escAttr(img.subtitulo || '')}');}"
              title="Clique para ampliar">
              <img class="stk-chat-img-thumb" src="${escAttr(img.url)}" alt="${escAttr(img.titulo || 'Faca')}" loading="lazy"
                onerror="this.outerHTML='<div class=&quot;stk-chat-img-fallback&quot;><i class=&quot;ph ph-image-broken fs-4&quot;></i><span>Imagem indisponível</span></div>'">
              <div class="stk-chat-img-caption">
                <div class="stk-chat-img-title">${escHtml(img.titulo || 'Faca')}</div>
                ${img.subtitulo ? `<div class="stk-chat-img-sub">${escHtml(img.subtitulo)}</div>` : ''}
              </div>
            </div>
          `).join('')}
        </div>
      `;
    }

    if (data.tabela && data.tabela.linhas?.length) {
      html += `
        <div class="table-responsive mt-2">
          <table class="table table-sm table-bordered align-middle mb-0" style="font-size:0.76rem;">
            <thead class="table-light">
              <tr>${data.tabela.colunas.map(c => `<th>${escHtml(c)}</th>`).join('')}</tr>
            </thead>
            <tbody>
              ${data.tabela.linhas.map(l =>
        l.every(v => v === '' || v === null || v === undefined)
          ? `<tr class="stk-table-sep"><td colspan="${data.tabela.colunas.length}"></td></tr>`
          : `<tr>${l.map(v => `<td>${escHtml(v)}</td>`).join('')}</tr>`
      ).join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    let repId = null;
    if (data.relatorio && data.relatorio.linhas?.length) {
      repId = `rep_${++relatorioSeq}`;
      relatoriosChat.set(repId, {
        ...data.relatorio,
        colunasAtivas: data.relatorio.colunas.map((_, idx) => idx)
      });
    }

    if (repId && data.relatorio.colunas.length > 1) {
      const cols = data.relatorio.colunas;
      html += `
        <div class="mt-2 pt-2 border-top" id="cols_${repId}">
          <div class="d-flex justify-content-between align-items-center mb-1">
            <span class="text-secondary fw-medium" style="font-size:0.7rem;">
              <i class="ph ph-columns"></i> Colunas no relatório (<span class="stk-rep-count">${cols.length}/${cols.length}</span>):
            </span>
            <button type="button" class="btn btn-link btn-sm p-0 text-decoration-none d-none stk-rep-reset"
              style="font-size:0.7rem;"
              onclick="StocklyApp.restaurarColunasRelatorio('${repId}')">
              Restaurar todas
            </button>
          </div>
          <div class="d-flex flex-wrap gap-1">
            ${cols.map((col, idx) => `
              <button type="button" class="stk-col-pill active" data-col-idx="${idx}"
                onclick="StocklyApp.alternarColunaRelatorio('${repId}', ${idx})"
                title="Clique para remover ou incluir esta coluna">
                <span>${escHtml(col)}</span>
                <i class="ph-bold ph-x"></i>
              </button>
            `).join('')}
          </div>
        </div>
      `;
    }

    if (repId || data.acoes?.length) {
      html += `<div class="d-flex flex-wrap gap-2 mt-2 pt-2 border-top">`;
      if (repId) {
        html += `
          <button type="button" class="btn btn-outline-success btn-sm py-1 px-2 d-inline-flex align-items-center gap-1"
            onclick="StocklyApp.baixarRelatorioChat('${repId}', 'excel')">
            <i class="ph ph-file-xls fs-6"></i> Excel
          </button>
          <button type="button" class="btn btn-outline-danger btn-sm py-1 px-2 d-inline-flex align-items-center gap-1"
            onclick="StocklyApp.baixarRelatorioChat('${repId}', 'pdf')">
            <i class="ph ph-file-pdf fs-6"></i> PDF
          </button>
        `;
      }
      if (data.acoes?.length) {
        html += data.acoes.map(a => `
          <button type="button" class="btn btn-stockly btn-sm py-1 px-2 d-inline-flex align-items-center gap-1"
            onclick="StocklyApp.gerarPedidoSugerido(${a.categoria_id}, ${a.fornecedor_id}, ${a.insumo_id}, ${a.qtd_sugerida})">
            <i class="ph ph-shopping-cart-simple"></i> ${escHtml(a.label)}
          </button>
        `).join('');
      }
      html += `</div>`;
    }

    if (data.pode_ensinar) {
      html += `
        <div class="mt-2">
          <button type="button" class="btn btn-outline-success btn-sm py-1 px-2"
            onclick="StocklyApp.abrirModalEnsinar('${escAttr(data.pergunta_original || '')}')">
            <i class="ph ph-brain"></i> Ensinar termo ao Assistente
          </button>
        </div>
      `;
    }

    if (data.pode_ensinar_chapa) {
      const lblChapa = data.chapa_sugerida ? ` da chapa ${escHtml(data.chapa_sugerida)}` : '';
      const textoBtn = data.encontrou_chapa
        ? `Adicionar mais caixas${lblChapa}`
        : `Ensinar caixas${lblChapa}`;
      html += `
        <div class="mt-2">
          <button type="button" class="btn btn-outline-success btn-sm py-1 px-2 d-inline-flex align-items-center gap-1"
            onclick="StocklyApp.abrirModalEnsinarChapa('${escAttr(data.chapa_sugerida || '')}')">
            <i class="ph ph-cube"></i> ${textoBtn}
          </button>
        </div>
      `;
    }

    botBubble.innerHTML = html;
    return { node: botBubble, repId };
  }

  function abrirImagemLeila(url, titulo = 'Imagem da Faca', subtitulo = '') {
    if (!url || !modalImagemLeila) return;
    document.getElementById('imgLeilaTitulo').textContent = titulo;
    document.getElementById('imgLeilaSubtitulo').textContent = subtitulo;
    document.getElementById('imgLeilaPreview').src = url;
    document.getElementById('imgLeilaLinkNovaAba').href = url;
    modalImagemLeila.show();
  }

  function atualizarUiColunasRelatorio(repId) {
    const rep = relatoriosChat.get(repId);
    const wrap = document.getElementById(`cols_${repId}`);
    if (!rep || !wrap) return;

    const ativas = new Set(rep.colunasAtivas);
    wrap.querySelectorAll('.stk-col-pill').forEach(btn => {
      const idx = Number(btn.dataset.colIdx);
      const isAtiva = ativas.has(idx);
      btn.classList.toggle('active', isAtiva);
      const ico = btn.querySelector('i');
      if (ico) ico.className = isAtiva ? 'ph-bold ph-x' : 'ph-bold ph-plus';
    });

    const countEl = wrap.querySelector('.stk-rep-count');
    if (countEl) countEl.textContent = `${rep.colunasAtivas.length}/${rep.colunas.length}`;

    const resetBtn = wrap.querySelector('.stk-rep-reset');
    if (resetBtn) resetBtn.classList.toggle('d-none', rep.colunasAtivas.length === rep.colunas.length);
  }

  function alternarColunaRelatorio(repId, colIdx) {
    const rep = relatoriosChat.get(repId);
    if (!rep) return;

    const pos = rep.colunasAtivas.indexOf(colIdx);
    if (pos >= 0) {
      if (rep.colunasAtivas.length <= 1) {
        return StocklyUI.toast('O relatório precisa manter ao menos 1 coluna.', 'warning');
      }
      rep.colunasAtivas.splice(pos, 1);
    } else {
      rep.colunasAtivas.push(colIdx);
      rep.colunasAtivas.sort((a, b) => a - b);
    }

    atualizarUiColunasRelatorio(repId);
  }

  function restaurarColunasRelatorio(repId) {
    const rep = relatoriosChat.get(repId);
    if (!rep) return;
    rep.colunasAtivas = rep.colunas.map((_, idx) => idx);
    atualizarUiColunasRelatorio(repId);
  }

  async function baixarRelatorioChat(repId, formato) {
    const rep = relatoriosChat.get(repId);
    if (!rep) {
      return StocklyUI.toast('Dados do relatório indisponíveis. Refaça a pesquisa.', 'warning');
    }

    const indices = rep.colunasAtivas?.length
      ? rep.colunasAtivas
      : rep.colunas.map((_, idx) => idx);

    const payload = {
      titulo: rep.titulo,
      subtitulo: rep.subtitulo,
      resumo: rep.resumo,
      agrupar_por: rep.agrupar_por || null,
      colunas: indices.map(i => rep.colunas[i]),
      linhas: rep.linhas.map(linha => indices.map(i => linha[i]))
    };

    StocklyUI.setLoading('#assistChatContainer', true, `Gerando ${formato.toUpperCase()}...`);
    try {
      const token = StocklyAPI.getToken();
      const res = await fetch(`${window.STOCKLY_CONFIG.API_BASE_URL}/assistente/relatorio`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ formato, ...payload })
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Falha ao gerar relatório.');
      }

      const blob = await res.blob();
      const ext = formato === 'excel' ? 'xlsx' : 'pdf';
      const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
      const filename = `stockly-relatorio-${stamp}.${ext}`;

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      StocklyUI.toast(`Relatório ${formato.toUpperCase()} gerado e baixado!`, 'success');
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
    } finally {
      StocklyUI.setLoading('#assistChatContainer', false);
    }
  }

  function perguntarRapido(texto) {
    const inp = document.getElementById('chatInput');
    if (!inp) return;
    inp.value = texto;
    document.getElementById('formChatAssist')?.requestSubmit();
  }

  function criarBolhaDigitando() {
    const bubble = document.createElement('div');
    bubble.className = 'stk-msg bot stk-typing';
    bubble.setAttribute('role', 'status');
    bubble.setAttribute('aria-label', 'Leila está digitando');
    bubble.innerHTML = `<span class="stk-typing-dots"><span></span><span></span><span></span></span>`;
    return bubble;
  }

  async function enviarPerguntaChat(e) {
    e.preventDefault();
    const inp = document.getElementById('chatInput');
    const btnEnviar = document.querySelector('#formChatAssist button[type="submit"]');
    const pergunta = inp.value.trim();
    if (!pergunta || inp.disabled) return;

    const feed = document.getElementById('chatMessages');
    feed.appendChild(criarBolhaUsuario(pergunta));
    inp.value = '';
    atualizarVisibilidadeChips();

    const typingBubble = criarBolhaDigitando();
    feed.appendChild(typingBubble);
    feed.scrollTop = feed.scrollHeight;

    inp.disabled = true;
    if (btnEnviar) btnEnviar.disabled = true;

    const inicio = Date.now();
    const delayOrganico = 550 + Math.floor(Math.random() * 320);

    try {
      const data = await StocklyAPI.request('/assistente/chat', {
        method: 'POST',
        body: JSON.stringify({ pergunta })
      });

      const restante = Math.max(0, delayOrganico - (Date.now() - inicio));
      if (restante > 0) {
        await new Promise(resolve => setTimeout(resolve, restante));
      }

      typingBubble.remove();
      const { node, repId } = criarBolhaBot(data);
      feed.appendChild(node);
      feed.scrollTop = feed.scrollHeight;
      carregarChipsAssistente();

      if (repId && data.formato_solicitado) {
        await baixarRelatorioChat(repId, data.formato_solicitado);
      }
    } catch (err) {
      typingBubble.remove();
      StocklyUI.toast(err.message, 'error');
    } finally {
      inp.disabled = false;
      if (btnEnviar) btnEnviar.disabled = false;
      inp.focus();
    }
  }

  function atualizarSugestoesDestino() {
    const list = document.getElementById('ensinarDestinoList');
    if (!list) return;
    const tipo = document.getElementById('ensinarTipo')?.value || '';

    let opcoes = [];
    if (tipo === 'FORNECEDOR') {
      opcoes = meta.fornecedores.map(f => f.nome);
    } else if (tipo === 'MATERIAL') {
      opcoes = meta.insumos.map(i => i.modelo);
    } else if (tipo === 'MEDIDA') {
      opcoes = meta.insumos.map(i => i.medida);
    } else {
      opcoes = [
        ...meta.categorias.map(c => c.nome),
        ...meta.fornecedores.map(f => f.nome),
        ...meta.insumos.map(i => i.modelo),
        ...meta.insumos.map(i => i.medida)
      ];
    }

    const unicas = Array.from(new Set(opcoes.filter(Boolean))).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    list.innerHTML = unicas.map(v => `<option value="${escAttr(v)}"></option>`).join('');
  }

  function abrirModalEnsinar(perguntaOriginal = '') {
    if (!modalEnsinar) return;
    document.getElementById('ensinarOrigem').value = perguntaOriginal;
    document.getElementById('ensinarDestino').value = '';
    document.getElementById('ensinarTipo').value = '';
    atualizarSugestoesDestino();
    modalEnsinar.show();
  }

  function adicionarAgradecimentoChat(texto) {
    const feed = document.getElementById('chatMessages');
    if (!feed || !texto) return;
    const bubble = document.createElement('div');
    bubble.className = 'stk-msg bot has-copy';
    bubble.dataset.copyText = limparMarkdownTexto(texto);
    bubble.innerHTML = `
      <div class="stk-msg-actions">
        <button type="button" class="stk-msg-action-btn"
          onclick="StocklyApp.copiarMensagemChat(this)"
          title="Copiar resposta"
          aria-label="Copiar resposta">
          <i class="ph ph-copy"></i>
        </button>
      </div>
      <div>${formatarTextoBot(texto)}</div>
    `;
    feed.appendChild(bubble);
    feed.scrollTop = feed.scrollHeight;
  }

  async function salvarSinonimo(e) {
    e.preventDefault();
    const origem = document.getElementById('ensinarOrigem').value.trim();
    const tipo = document.getElementById('ensinarTipo').value;
    const destino = document.getElementById('ensinarDestino').value.trim();

    const palavras = origem.split(/[,;\n]+/).map(s => s.trim()).filter(Boolean);
    if (!palavras.length) {
      return StocklyUI.toast('Informe ao menos uma palavra-chave.', 'warning');
    }
    if (!tipo) {
      return StocklyUI.toast('Selecione o tipo do termo.', 'warning');
    }
    if (!destino) {
      return StocklyUI.toast('Informe o significado oficial no Stockly.', 'warning');
    }

    StocklyUI.setLoading('#ensinarBody', true);
    try {
      const res = await StocklyAPI.request('/assistente/sinonimos', {
        method: 'POST',
        body: JSON.stringify({
          termo_origem: palavras.join(', '),
          termo_destino: destino,
          tipo
        })
      });
      modalEnsinar.hide();
      StocklyUI.toast(res.message || 'Palavras-chave aprendidas globalmente!', 'success');
      if (res.agradecimento_chat) adicionarAgradecimentoChat(res.agradecimento_chat);
      carregarChipsAssistente();
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
    } finally {
      StocklyUI.setLoading('#ensinarBody', false);
    }
  }

  function abrirModalEnsinarChapa(chapa = '') {
    if (!modalEnsinarChapa) return;
    document.getElementById('ensinarChapaCodigo').value = chapa;
    document.getElementById('ensinarChapaModelos').value = '';
    document.getElementById('ensinarChapaObs').value = '';
    modalEnsinarChapa.show();
    setTimeout(() => {
      const foco = chapa ? 'ensinarChapaModelos' : 'ensinarChapaCodigo';
      document.getElementById(foco)?.focus();
    }, 200);
  }

  async function salvarChapaCaixas(e) {
    e.preventDefault();
    const chapa = document.getElementById('ensinarChapaCodigo').value.trim();
    const modelos = document.getElementById('ensinarChapaModelos').value.trim();
    const observacao = document.getElementById('ensinarChapaObs').value.trim();

    if (!chapa || !modelos) {
      return StocklyUI.toast('Informe a chapa e pelo menos um modelo de caixa.', 'warning');
    }

    StocklyUI.setLoading('#ensinarChapaBody', true, 'Salvando modelos...');
    try {
      const res = await StocklyAPI.request('/assistente/chapa-caixas', {
        method: 'POST',
        body: JSON.stringify({ chapa, modelos, observacao })
      });
      modalEnsinarChapa.hide();
      StocklyUI.toast(res.message || 'Modelos da chapa salvos!', 'success');
      if (res.agradecimento_chat) adicionarAgradecimentoChat(res.agradecimento_chat);
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
    } finally {
      StocklyUI.setLoading('#ensinarChapaBody', false);
    }
  }

  function atualizarModoFeedbackLeila() {
    const modo = document.querySelector('input[name="fbModo"]:checked')?.value || 'APROVADA';
    const isCorrigir = modo === 'CORRIGIDA';
    document.getElementById('fbBlocoAprovar')?.classList.toggle('d-none', isCorrigir);
    document.getElementById('fbBlocoCorrigir')?.classList.toggle('d-none', !isCorrigir);

    const btn = document.getElementById('fbBtnSalvar');
    if (btn) {
      btn.textContent = isCorrigir ? 'Salvar Correção e Ensinar' : 'Confirmar Aprovação';
    }
    if (isCorrigir) atualizarTipoCorrecaoLeila();
  }

  function atualizarTipoCorrecaoLeila() {
    const tipo = document.getElementById('fbTipoCorrecao')?.value || 'RESPOSTA_DIRETA';
    document.querySelectorAll('#fbBlocoCorrigir .fb-grupo').forEach(el => {
      el.classList.toggle('d-none', el.dataset.tipo !== tipo);
    });

    if (tipo === 'CHAPA_CAIXAS') {
      const removendo = document.getElementById('fbChapaAcao')?.value === 'REMOVER';
      document.getElementById('fbWrapQtdChapa')?.classList.toggle('d-none', removendo);
      document.getElementById('fbWrapMedChapa')?.classList.toggle('d-none', removendo);
    }
  }

  function abrirFeedbackLeila(msgId) {
    const item = respostasChatMap.get(msgId);
    if (!item || !modalFeedbackLeila) return;

    const ctx = item.contexto_ensino || {};
    const respLimpa = String(item.resposta || '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*(.+?)\*/g, '$1');

    document.getElementById('fbMsgId').value = msgId;
    document.getElementById('fbChatLogId').value = item.chat_log_id || '';
    document.getElementById('fbIntencao').value = item.intencao || '';
    document.getElementById('fbResumoPergunta').textContent = item.pergunta_original || '-';
    document.getElementById('fbResumoResposta').textContent = respLimpa || '-';

    // Se a Leila não soube responder, já abre direto no modo "Corrigir / Ensinar"
    const abrirCorrigir = item.encontrou_chapa === false || item.pode_ensinar === true;
    document.getElementById(abrirCorrigir ? 'fbModoCorrigir' : 'fbModoAprovar').checked = true;

    const selTipo = document.getElementById('fbTipoCorrecao');
    if (selTipo) selTipo.value = ctx.tipo_sugerido || 'RESPOSTA_DIRETA';

    // Pré-preenchimento dinâmico dos campos conforme o contexto da pergunta
    document.getElementById('fbRespCorreta').value = '';
    document.getElementById('fbPalavrasChave').value = '';
    document.getElementById('fbChapaCodigo').value = ctx.chapa || item.chapa_sugerida || '';
    document.getElementById('fbChapaAcao').value = 'SALVAR';
    document.getElementById('fbCaixaModelo').value = ctx.caixa || '';
    document.getElementById('fbQtdChapasCaixa').value = '1';
    document.getElementById('fbChapaMedidaOpc').value = ctx.medida || '';
    document.getElementById('fbMedChapa').value = ctx.chapa || item.chapa_sugerida || '';
    document.getElementById('fbMedValor').value = ctx.medida || '';
    document.getElementById('fbSinOrigem').value = item.pergunta_original || '';
    document.getElementById('fbSinTipo').value = 'GERAL';
    document.getElementById('fbSinDestino').value = '';

    atualizarSugestoesDestino();
    atualizarModoFeedbackLeila();
    atualizarTipoCorrecaoLeila();
    modalFeedbackLeila.show();
  }

  async function salvarFeedbackLeila(e) {
    e.preventDefault();
    const msgId = document.getElementById('fbMsgId').value;
    const item = respostasChatMap.get(msgId);
    if (!item) return;

    const status = document.querySelector('input[name="fbModo"]:checked')?.value || 'APROVADA';
    const tipoCorrecao = document.getElementById('fbTipoCorrecao')?.value || 'RESPOSTA_DIRETA';

    const payload = {
      chat_log_id: document.getElementById('fbChatLogId').value || null,
      pergunta_original: item.pergunta_original || '',
      resposta_anterior: item.resposta || '',
      intencao: item.intencao || null,
      status,
      tipo_correcao: status === 'APROVADA' ? 'APROVACAO' : tipoCorrecao
    };

    if (status === 'CORRIGIDA') {
      if (tipoCorrecao === 'RESPOSTA_DIRETA') {
        payload.resposta_corrigida = document.getElementById('fbRespCorreta').value.trim();
        payload.palavras_chave = document.getElementById('fbPalavrasChave').value.trim();
        if (!payload.resposta_corrigida) {
          return StocklyUI.toast('Escreva a resposta correta para ensinar a Leila.', 'warning');
        }
      } else if (tipoCorrecao === 'CHAPA_CAIXAS') {
        payload.chapa = document.getElementById('fbChapaCodigo').value.trim();
        payload.caixa = document.getElementById('fbCaixaModelo').value.trim();
        payload.acao_chapa_caixa = document.getElementById('fbChapaAcao').value;
        payload.qtd_chapas_caixa = Number(document.getElementById('fbQtdChapasCaixa').value || 1);
        payload.medida = document.getElementById('fbChapaMedidaOpc').value.trim();
        if (!payload.chapa || !payload.caixa) {
          return StocklyUI.toast('Informe a chapa e o modelo da caixa.', 'warning');
        }
      } else if (tipoCorrecao === 'MEDIDA_CHAPA') {
        payload.chapa = document.getElementById('fbMedChapa').value.trim();
        payload.medida = document.getElementById('fbMedValor').value.trim();
        if (!payload.chapa || !payload.medida) {
          return StocklyUI.toast('Informe a chapa e a medida correta em mm.', 'warning');
        }
      } else if (tipoCorrecao === 'SINONIMO') {
        payload.termo_origem = document.getElementById('fbSinOrigem').value.trim();
        payload.sinonimo_tipo = document.getElementById('fbSinTipo').value;
        payload.termo_destino = document.getElementById('fbSinDestino').value.trim();
        if (!payload.termo_origem || !payload.termo_destino) {
          return StocklyUI.toast('Informe as palavras-chave e o significado oficial.', 'warning');
        }
      }
    }

    StocklyUI.setLoading('#fbLeilaBody', true, 'Salvando aprendizado...');
    try {
      const res = await StocklyAPI.request('/assistente/feedback', {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      item.statusFeedback = status;
      const btnIcon = document.getElementById(`fbBtn_${msgId}`);
      if (btnIcon) {
        btnIcon.classList.toggle('is-approved', status === 'APROVADA');
        btnIcon.classList.toggle('is-corrected', status === 'CORRIGIDA');
        btnIcon.title = status === 'APROVADA'
          ? 'Resposta aprovada (clique para revisar)'
          : 'Correção ensinada à Leila (clique para editar)';
        btnIcon.innerHTML = status === 'APROVADA'
          ? '<i class="ph-fill ph-check-circle"></i>'
          : '<i class="ph-fill ph-sparkle"></i>';
      }

      modalFeedbackLeila.hide();
      StocklyUI.toast(res.message || 'Aprendizado salvo com sucesso!', 'success');
      if (res.agradecimento_chat) adicionarAgradecimentoChat(res.agradecimento_chat);
      carregarChipsAssistente();
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
    } finally {
      StocklyUI.setLoading('#fbLeilaBody', false);
    }
  }

  async function treinarPadroes() {
    StocklyUI.setLoading('#assistenteBody', true, 'Executando aprendizado em Python...');
    try {
      const res = await StocklyAPI.request('/assistente/treinar', { method: 'POST' });
      const extraSin = res.sinonimos_aprendidos ? `, ${res.sinonimos_aprendidos} novos sinônimos` : '';
      StocklyUI.toast(
        `Padrões atualizados: ${res.insumos_analisados} insumos, ${res.fornecedores_analisados} fornecedores${extraSin} (fator Ecoflow ${res.fator_demanda_ecoflow}x).`,
        'success'
      );
      await carregarAssistente();
      await carregarChipsAssistente();
    } catch (err) {
      StocklyUI.toast(err.message, 'error');
    } finally {
      StocklyUI.setLoading('#assistenteBody', false);
    }
  }

  function gerarPedidoSugerido(categoriaId, fornecedorId, insumoId, qtdSugerida) {
    offcanvasAssist?.hide();

    const selCat = document.getElementById('pedCategoria');
    const selForn = document.getElementById('pedFornecedor');
    selCat.value = String(categoriaId);
    selForn.value = fornecedorId ? String(fornecedorId) : '';

    document.getElementById('pedData').value = new Date().toISOString().slice(0, 10);
    document.getElementById('pedPrevisao').value = '';
    document.getElementById('linhasPedido').innerHTML = '';
    addLinhaPedido();

    const primeiraLinha = document.querySelector('#linhasPedido .linha-pedido');
    if (primeiraLinha) {
      primeiraLinha.querySelector('.sel-insumo').value = String(insumoId);
      primeiraLinha.querySelector('.inp-qtd').value = qtdSugerida;
    }

    modalNovoPed.show();
    StocklyUI.toast('Pedido pré-preenchido pelo Assistente. Revise e salve!', 'info');
  }

  document.addEventListener('DOMContentLoaded', init);

  return {
    loadDashboard,
    loadEstoque,
    selecionarCategoriaEstoque,
    loadCompras,
    irParaPaginaCompras,
    limparFiltrosCompras,
    abrirDetalhePedido,
    abrirRecebimentoDoDetalhePedido,
    enviarDoDetalhePedido,
    editarDoDetalhePedido,
    cancelarDoDetalhePedido,
    excluirDoDetalhePedido,
    abrirModalRelatorioCompras,
    alternarSelecaoPedidoRelatorio,
    marcarTodosRelatorioCompras,
    gerarRelatorioCompras,
    loadSuprimentos,
    loadMovimentacoes,
    abrirAjuste,
    abrirRecebimento,
    cancelarPedido,
    excluirPedido,
    abrirModalFornecedor,
    desativarFornecedor,
    abrirModalInsumo,
    addLinhaFornecedorInsumo,
    desativarInsumo,
    abrirDetalheKpi,
    abrirAjusteDoKpi,
    abrirRecebimentoDoKpi,
    abrirAssistente,
    carregarAssistente,
    gerarPedidoSugerido,
    perguntarRapido,
    abrirModalEnsinar,
    abrirModalEnsinarChapa,
    abrirFeedbackLeila,
    abrirImagemLeila,
    abrirResultadoPesquisaGlobal,
    copiarMensagemChat,
    baixarRelatorioChat,
    treinarPadroes,
    abrirModalEnvioPorId,
    execEditorCmd,
    removerImagemEnvio,
    copiarImagemEnvio,
    alternarColunaRelatorio,
    restaurarColunasRelatorio
  };
})();