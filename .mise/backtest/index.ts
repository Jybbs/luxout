import { backtest } from './backtest.ts'

console.log(await backtest(process.argv.slice(2)))
