import { RecallDashboard } from '@/components/recall-dashboard'
import { DemoDataProvider } from '@/components/demo-data-provider'
import { ThemeProvider } from '@/components/theme-provider'

export default function Page() {
  return (
    <ThemeProvider>
      <DemoDataProvider>
        <RecallDashboard />
      </DemoDataProvider>
    </ThemeProvider>
  )
}
