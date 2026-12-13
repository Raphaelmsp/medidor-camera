# 📏 Medidor pela Câmera

App web para medir **paredes, chão, móveis e objetos** em centímetros e metros usando a câmera do celular e uma referência de tamanho conhecido (folha A4, piso/azulejo, porta, cartão ou tamanho personalizado).

## Régua em realidade aumentada (modo principal)

No Chrome do Android (aparelho com suporte a RA), toque em **Abrir régua em RA**: aponte a câmera, mire o círculo no ponto inicial e toque em **Marcar ponto**; mire no ponto final e marque de novo. A distância real entre os pontos aparece em cm e metros, com marcas de régua a cada 10 cm ao longo da linha. Escolha o tipo (largura, altura, comprimento, profundidade) antes de marcar — dá para medir várias dimensões na mesma sessão. Não precisa de objeto de referência: o celular usa câmera + sensores de movimento (WebXR/ARCore).

## Como funciona (modo por foto)

**Parede, chão ou móvel (superfície plana)** — modo principal:

1. Referência no mesmo plano: folha A4 colada na parede, piso/azulejo de tamanho conhecido no chão, folha A4 na frente do móvel — ou uma porta padrão (80 × 210 cm) para paredes inteiras.
2. Abra a câmera no app (ou escolha uma foto) pegando a referência e toda a área a medir.
3. Toque nos **4 cantos** da referência (superior esquerdo → superior direito → inferior direito → inferior esquerdo). Isso calibra o plano e corrige a perspectiva da foto (homografia).
4. Toque nos dois extremos do que quer medir — largura da parede, comprimento do cômodo, altura do móvel. Resultado em cm e metros.

**Objeto pequeno:** referência ao lado do objeto, toque nos 2 extremos dela e nos 2 do objeto (regra de três sobre os pixels).

Arraste os pontos para ajustar, faça várias medições na mesma foto e baixe a foto anotada.

## Precisão

É uma estimativa por foto e **não substitui uma trena**. Para melhores resultados:

- A referência precisa estar **no mesmo plano** do que será medido (na parede, no chão ou na frente do móvel).
- Quanto maior a referência em relação à área medida, melhor: porta para parede inteira, folha A4 para móveis e trechos menores, piso para o chão.
- Marque os cantos da referência com cuidado e ajuste arrastando os pontos.

## Rodar localmente

A câmera do navegador exige HTTPS ou `localhost`:

```bash
npx serve .
# ou
python3 -m http.server 8000
```

Abra `http://localhost:8000` no computador. No celular, use a versão publicada (GitHub Pages, HTTPS) para a câmera funcionar — ou o botão **Usar foto**, que funciona em qualquer caso.

## Tecnologias

HTML, CSS e JavaScript puros (sem build), `getUserMedia` para a câmera e SVG para as marcações. PWA instalável pela tela inicial do celular.

---

Feito por Raphael Miranda · RMSPedro Soluções
