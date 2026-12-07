import { Configuracion } from './contenido'

export default function ConfiguracionPage({ searchParams }: { searchParams: Promise<{ ambito?: string }> }) {
  return <Configuracion searchParams={searchParams} />
}
