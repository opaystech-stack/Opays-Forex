import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { RagModule } from '../rag/rag.module';
import { ExpenseEntity } from './expense.entity';
import { ExpensesController } from './expenses.controller';
import { ExpensesService } from './expenses.service';

/**
 * Module `expenses` — réception des Depense via `/sync/push` et lecture cloisonnée (design §B1).
 *
 * Importe `RagModule` pour réutiliser le `CloisonnementGuard` et le resolver d'`AiScope`
 * (cloisonnement double niveau partagé, jamais redéfini). Exporte `ExpensesService` afin que le
 * `SyncModule` puisse router les changements `expense` du lot `/sync/push`.
 */
@Module({
  imports: [TypeOrmModule.forFeature([ExpenseEntity]), RagModule],
  controllers: [ExpensesController],
  providers: [ExpensesService],
  exports: [ExpensesService],
})
export class ExpensesModule {}
