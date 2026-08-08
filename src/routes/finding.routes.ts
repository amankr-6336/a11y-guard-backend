import { Router, Request, Response } from 'express';
import prisma from '../db/prisma';

const router = Router();

/**
 * PATCH /api/findings/:id - Update review status of a scan finding
 */
router.patch('/findings/:id', async (req: Request, res: Response) => {
  const { id } = req.params;
  const { reviewStatus, suggestedFix } = req.body;

  const validStatuses = ['pending', 'approved', 'rejected', 'edited'];
  if (!reviewStatus || !validStatuses.includes(reviewStatus)) {
    return res.status(400).json({ 
      error: `Invalid review status. Must be one of: ${validStatuses.join(', ')}` 
    });
  }

  try {
    const finding = await prisma.finding.findUnique({
      where: { id }
    });

    if (!finding) {
      return res.status(404).json({ error: 'Finding not found' });
    }

    const updateData: any = {
      reviewStatus,
      reviewedAt: new Date()
    };

    if (suggestedFix !== undefined) {
      updateData.suggestedFix = suggestedFix;
    }

    const updatedFinding = await prisma.finding.update({
      where: { id },
      data: updateData
    });

    res.json(updatedFinding);
  } catch (error) {
    console.error('Failed to update finding status:', error);
    res.status(500).json({ error: 'Failed to update finding status' });
  }
});

export default router;
