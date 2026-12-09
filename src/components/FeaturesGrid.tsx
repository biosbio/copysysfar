import { Barcode, Boxes, ClipboardList, CreditCard, Store, UsersRound } from "lucide-react";

const features = [
  { icon: Barcode, title: "Ponto de venda", text: "Organize o atendimento e mantenha os itens da venda reunidos em uma tela." },
  { icon: Boxes, title: "Estoque", text: "Tenha uma visão mais clara dos produtos e das necessidades de reposição." },
  { icon: Store, title: "Multi-loja", text: "Acompanhe a operação de cada unidade no mesmo sistema." },
  { icon: ClipboardList, title: "Cadastro de produtos", text: "Centralize informações de preço, código e quantidade em estoque." },
  { icon: CreditCard, title: "Confirmação manual de pagamentos", text: "Cartão na maquininha, dinheiro, Orange Money e Mobile Money são recebidos fora do sistema e confirmados pelo vendedor." },
  { icon: UsersRound, title: "Equipe e acessos", text: "A plataforma prevê perfis para organizar responsabilidades conforme a rotina da equipe." },
];

export default function FeaturesGrid() {
  return (
    <section className="bg-white px-5 py-20 sm:px-8 sm:py-24" id="recursos">
      <div className="mx-auto max-w-7xl">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-bold uppercase tracking-[.16em] text-emerald-700">Recursos previstos</p>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">As ferramentas essenciais da sua operação</h2>
          <p className="mt-4 text-base leading-7 text-slate-600">Uma visão dos fluxos que a Farmabis está sendo preparada para reunir. Parte das integrações ainda está em desenvolvimento.</p>
        </div>
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map(({ icon: Icon, title, text }) => (
            <article className="group rounded-3xl border border-slate-200 bg-white p-6 transition hover:-translate-y-1 hover:border-emerald-200 hover:shadow-xl hover:shadow-emerald-950/5" key={title}>
              <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-800 transition group-hover:bg-emerald-700 group-hover:text-white">
                <Icon aria-hidden="true" size={22} />
              </span>
              <h3 className="mt-5 text-lg font-bold text-slate-950">{title}</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">{text}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
