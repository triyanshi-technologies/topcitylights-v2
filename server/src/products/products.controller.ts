import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiOperation } from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import type { AuthUser } from '../auth/auth-user.js';
import { RawResponse } from '../common/api-response.js';
import { idParam } from '../customers/customer.schemas.js';
import { RequirePermission } from '../rbac/permission.policy.js';
import { MAX_IMAGE_BYTES } from './product-image.js';
import { productCreateSchema, productListSchema, productUpdateSchema } from './product.schemas.js';
import type { ProductCreate, ProductListQuery, ProductUpdate } from './product.schemas.js';
import { ProductsService } from './products.service.js';

/** The catalog: anyone signed in reads it (to pick products for customers); product.manage edits it. */
@ApiCookieAuth()
@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  @Can.Anyone()
  list(@Query({ schema: productListSchema }) q: ProductListQuery) {
    return this.products.list(q);
  }

  @Post()
  @RequirePermission('product.manage')
  create(@Body({ schema: productCreateSchema }) body: ProductCreate, @CurrentUser() user: AuthUser) {
    return this.products.create(user, body);
  }

  @Get(':id')
  @Can.Anyone()
  get(@Param('id', { schema: idParam }) id: string) {
    return this.products.get(id);
  }

  @Patch(':id')
  @RequirePermission('product.manage')
  update(@Param('id', { schema: idParam }) id: string, @Body({ schema: productUpdateSchema }) body: ProductUpdate) {
    return this.products.update(id, body);
  }

  @Delete(':id')
  @RequirePermission('product.manage')
  remove(@Param('id', { schema: idParam }) id: string) {
    return this.products.remove(id);
  }

  @ApiOperation({ summary: 'The image (WebP; older uploads may be JPEG or PNG), streamed from Google Drive.' })
  @Get(':id/image')
  @RawResponse()
  @Can.Anyone()
  image(@Param('id', { schema: idParam }) id: string) {
    return this.products.image(id);
  }

  /** Guards run before the interceptor: no product.manage, no upload. Over 20 MB is a 413. */
  @Put(':id/image')
  @RequirePermission('product.manage')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_IMAGE_BYTES, files: 1 } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } },
  })
  setImage(@Param('id', { schema: idParam }) id: string, @UploadedFile() file: Express.Multer.File | undefined) {
    return this.products.setImage(id, file);
  }

  @Delete(':id/image')
  @RequirePermission('product.manage')
  clearImage(@Param('id', { schema: idParam }) id: string) {
    return this.products.clearImage(id);
  }
}
