import * as common from '@nestjs/common';
import * as core from '@nestjs/core';
import createApp from '../shared-app.cjs';

export const AppModule = createApp(common, core);
