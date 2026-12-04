import Museum from "./museum";
import collection from "../data/exhibits.json";

export default function Home() {
  return <Museum exhibits={collection.exhibits} />;
}
