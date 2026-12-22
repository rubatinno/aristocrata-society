import { requireStudent } from "@/lib/auth/session";
import { PageHeader } from "@/components/ui/primitives";
import { NoMenteeProfile } from "@/components/mentee-area/no-profile";
import { ProdutosWorkspace } from "@/components/mentee-area/produtos-workspace";
import { hasMenteeProfile, listCreatives, listProducts } from "@/lib/mentee-area/service";

export const metadata = { title: "Produtos e criativos" };

export default async function ProductsPage() {
  const user = await requireStudent();
  let content = <NoMenteeProfile />;
  if (await hasMenteeProfile(user.id)) {
    const [products, creatives] = await Promise.all([listProducts(user.id), listCreatives(user.id)]);
    content = <ProdutosWorkspace initialProducts={products} initialCreatives={creatives} />;
  }
  return (
    <>
      <PageHeader title="Produtos e criativos" description="Sua central para organizar produtos e criativos testados, junto com o mentor." />
      {content}
    </>
  );
}
