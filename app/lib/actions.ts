'use server';
import { z } from 'zod';
import prisma from './prisma';
import { auth } from '../../auth';
import { Prisma } from '@prisma/client';

async function requireAuthenticatedUserId(): Promise<string> {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error('Unauthorized');
  }
  return session.user.id;
}

// Zod schema for saveSection input data
const SaveSectionInputSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, { message: 'Title is required and must be a non-empty string.' })
    .max(100, { message: 'Title must be 100 characters or fewer.' }),
  fieldNames: z
    .array(
      z
        .string()
        .trim()
        .min(1, { message: 'Field name must be a non-empty string.' })
        .max(100, { message: 'Field name must be 100 characters or fewer.' })
    )
    .max(100, { message: 'A section can have at most 100 items.' }),
  fieldValues: z.array(z.number().finite()).max(100),
  month: z.date({
    invalid_type_error: 'Month is required and must be a valid Date object.',
  }),
  assetClass: z.enum(['ASSET', 'DEBT'], {
    errorMap: () => ({
      message: 'Asset class must be either "ASSET" or "DEBT".',
    }),
  }),
  id: z.number().int().positive().optional(),
}).refine((data) => data.fieldNames.length === data.fieldValues.length, {
  message: 'Field names and values arrays must have the same length.',
  path: ['fieldNames'],
});

interface SectionItemCreateInput {
  label: string;
  value: number;
}

interface SectionUpdateInput {
  title: string;
  month: Date;
  assetClass: string;
  userId: string;
  values: {
    create: SectionItemCreateInput[];
    deleteMany: { sectionId: number };
  };
}

interface SectionCreateInput {
  title: string;
  month: Date;
  assetClass: string;
  userId: string;
  values: {
    create: SectionItemCreateInput[];
  };
}

export async function saveSection(data: {
  title: string;
  fieldNames: string[];
  fieldValues: number[];
  month: Date;
  assetClass: string;
  id?: number;
}) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return { error: 'Unauthorized', success: false };
    }
    const userId = session.user.id;

    const result = SaveSectionInputSchema.safeParse(data);

    if (!result.success) {
      return {
        error: 'Validation failed',
        issues: result.error.issues,
        success: false,
      };
    }

    const { id, title, fieldNames, fieldValues, month, assetClass } =
      result.data;

    const sectionItemsToCreate: SectionItemCreateInput[] = fieldNames.map(
      (name: string, index: number) => ({
        label: name,
        value: Math.round(fieldValues[index]),
      })
    );

    if (id) {
      const existingSection = await prisma.section.findFirst({
        where: { id, userId },
      });

      if (!existingSection) {
        return {
          error:
            'Section not found or user not authorized to update this section.',
          success: false,
        };
      }
      const sectionData: SectionUpdateInput = {
        title,
        month,
        assetClass,
        userId,
        values: {
          deleteMany: { sectionId: id },
          create: sectionItemsToCreate,
        },
      };
      const updatedSection = await updateSection(sectionData, id, userId);

      return { success: true, section: updatedSection };
    } else {
      const sectionData: SectionCreateInput = {
        title,
        month,
        assetClass,
        userId,
        values: {
          create: sectionItemsToCreate,
        },
      };
      const newSection = await createNewSection(sectionData);
      return { success: true, section: newSection };
    }
  } catch (error) {
    console.error('Error saving section:', error);
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      // P2002 is unique constraint violation
      if (error.code === 'P2002') {
        return {
          error: 'A section with this identifier already exists.',
          success: false,
        };
      }
    }
    return {
      error: 'Failed to save section due to a server error.',
      success: false,
    };
  }
}

const createNewSection = async (data: SectionCreateInput) => {
  return await prisma.section.create({
    data,
    include: {
      values: true,
    },
  });
};

const updateSection = async (
  data: SectionUpdateInput,
  id: number,
  userId: string
) => {
  return await prisma.section.update({
    where: { id, userId },
    data,
    include: {
      values: true,
    },
  });
};

export const copyMonth = async (dateString: string) => {
  const userId = await requireAuthenticatedUserId();

  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) {
    throw new Error('Invalid date');
  }

  const lastMonthFirstDay = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 1, 1)
  );
  const lastMonthLastDay = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 0, 23, 59, 59, 999)
  );

  const original = await prisma.section.findMany({
    where: {
      userId,
      month: {
        gte: lastMonthFirstDay,
        lte: lastMonthLastDay,
      },
    },
    include: {
      values: true,
    },
  });

  const newValues = original.map((value) => {
    const modifiedValues = value.values.map((sectionItem) => ({
      label: sectionItem.label,
      value: sectionItem.value,
    }));
    return {
      month: date,
      values: modifiedValues,
      title: value.title,
      userId,
      assetClass: value.assetClass,
    };
  });

  return await createSectionsWithItems(newValues);
};

const createSectionsWithItems = async (
  data: {
    title: string;
    month: Date;
    userId: string;
    assetClass: string;
    values: { label: string; value: number }[];
  }[]
) => {
  return await Promise.all(
    data.map((section) =>
      prisma.section.upsert({
        where: {
          userId_title_month: {
            userId: section.userId,
            title: section.title,
            month: section.month,
          },
        },
        update: {
          assetClass: section.assetClass,
          values: {
            deleteMany: {},
            create: section.values,
          },
        },
        create: {
          title: section.title,
          month: section.month,
          userId: section.userId,
          assetClass: section.assetClass,
          values: {
            create: section.values,
          },
        },
        include: {
          values: true,
        },
      })
    )
  );
};

export const deleteSectionItem = async (id: number) => {
  const userId = await requireAuthenticatedUserId();

  if (!Number.isInteger(id) || id <= 0) {
    throw new Error('Invalid Section Item ID');
  }

  const deleted = await prisma.sectionItem.deleteMany({
    where: {
      id,
      Section: { userId },
    },
  });

  if (deleted.count === 0) {
    throw new Error('Section Item Does Not Exist');
  }
};

export const deleteSection = async (id: number) => {
  const userId = await requireAuthenticatedUserId();

  if (!Number.isInteger(id) || id <= 0) {
    throw new Error('Invalid Section ID');
  }

  const deleted = await prisma.section.deleteMany({
    where: { id, userId },
  });

  if (deleted.count === 0) {
    throw new Error('Section Does Not Exist');
  }
};

export const updateSectionItem = async (id: number, value: number) => {
  const userId = await requireAuthenticatedUserId();

  if (!Number.isInteger(id) || id <= 0) {
    throw new Error('Invalid Section Item ID');
  }

  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error('Invalid Section Item Value');
  }

  const existing = await prisma.sectionItem.findFirst({
    where: {
      id,
      Section: { userId },
    },
    select: { id: true },
  });

  if (!existing) {
    throw new Error('Section Item Does Not Exist');
  }

  return await prisma.sectionItem.update({
    where: { id: existing.id },
    data: {
      value: Math.round(value),
    },
  });
};
