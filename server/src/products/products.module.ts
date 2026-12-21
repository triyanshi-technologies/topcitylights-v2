import { Module } from '@nestjs/common';
import { DriveModule } from '../drive/drive.module.js';
import { CustomerProductsController } from './customer-products.controller.js';
import { CustomerProductsService } from './customer-products.service.js';
import { ProductsController } from './products.controller.js';
import { ProductsService } from './products.service.js';

@Module({
  imports: [DriveModule],
  controllers: [ProductsController, CustomerProductsController],
  providers: [ProductsService, CustomerProductsService],
})
export class ProductsModule {}
